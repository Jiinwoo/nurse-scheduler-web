from typing import List, Optional, Any
from uuid import UUID
from fastapi import APIRouter, HTTPException, Depends, Query, BackgroundTasks
from sqlmodel import Session

from app.api.deps import SessionDep, get_current_active_superuser
from app.models import (
    User, Message, SchedulePublic, SchedulesPublic,
    ScheduleUpdate, ScheduleGenerateRequest,
    ScheduleWithAssignments, ScheduleStatus
)
from app.nurse_crud import schedule as schedule_crud
from app.services import scheduler_service

router = APIRouter()


@router.post("/generate", response_model=SchedulesPublic)
def generate_schedule(
    *,
    session: SessionDep,
    schedule_request: ScheduleGenerateRequest,
    current_user: User = Depends(get_current_active_superuser)
) -> Any:
    """스케줄 생성"""
    try:
        schedules = scheduler_service.generate_schedule(
            session,
            year=schedule_request.year,
            month=schedule_request.month,
            holidays=schedule_request.holidays,
            holidays_over=schedule_request.holidays_over,
            num_solutions=schedule_request.num_solutions,
            reduced_acting_dates=schedule_request.reduced_acting_dates,
            created_by=current_user.id
        )

        return SchedulesPublic(data=schedules, count=len(schedules))

    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to generate schedule: {str(e)}"
        )


@router.get("/", dependencies=[Depends(get_current_active_superuser)], response_model=SchedulesPublic)
def read_schedules(
    session: SessionDep,
    year: Optional[int] = Query(None, ge=2020, le=2100),
    month: Optional[int] = Query(None, ge=1, le=12),
    status: Optional[ScheduleStatus] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100)
) -> Any:
    """스케줄 목록 조회"""
    schedules = schedule_crud.get_schedules(
        session,
        year=year,
        month=month,
        status=status,
        skip=skip,
        limit=limit
    )
    count = schedule_crud.count_schedules(
        session,
        year=year,
        month=month,
        status=status
    )

    return SchedulesPublic(data=schedules, count=count)


@router.get("/{schedule_id}", dependencies=[Depends(get_current_active_superuser)], response_model=ScheduleWithAssignments)
def read_schedule(
    schedule_id: UUID,
    session: SessionDep
) -> Any:
    """특정 스케줄 상세 조회 (배정 정보 포함)"""
    schedule = schedule_crud.get_schedule(session, schedule_id)
    if not schedule:
        raise HTTPException(status_code=404, detail="Schedule not found")

    assignments = schedule_crud.get_assignments(session, schedule_id)

    return ScheduleWithAssignments(
        id=schedule.id,
        year=schedule.year,
        month=schedule.month,
        holidays=schedule.holidays,
        holidays_over=schedule.holidays_over,
        status=schedule.status,
        created_at=schedule.created_at,
        created_by=schedule.created_by,
        assignments=assignments
    )


@router.put("/{schedule_id}/status", response_model=SchedulePublic)
def update_schedule_status(
    *,
    session: SessionDep,
    schedule_id: UUID,
    status_update: ScheduleUpdate,
    current_user: User = Depends(get_current_active_superuser)
) -> Any:
    """스케줄 상태 변경 (DRAFT → APPROVED → PUBLISHED)"""
    if not status_update.status:
        raise HTTPException(status_code=400, detail="Status must be provided")

    schedule = schedule_crud.update_schedule_status(
        session, schedule_id, status_update.status
    )
    if not schedule:
        raise HTTPException(status_code=404, detail="Schedule not found")

    return schedule


@router.delete("/{schedule_id}")
def delete_schedule(
    *,
    session: SessionDep,
    schedule_id: UUID,
    current_user: User = Depends(get_current_active_superuser)
) -> Message:
    """스케줄 삭제"""
    success = schedule_crud.delete_schedule(session, schedule_id)
    if not success:
        raise HTTPException(status_code=404, detail="Schedule not found")
    return Message(message="Schedule deleted successfully")


@router.get("/{schedule_id}/statistics", dependencies=[Depends(get_current_active_superuser)])
def get_schedule_statistics(
    schedule_id: UUID,
    session: SessionDep
) -> Any:
    """스케줄 통계 정보 조회"""
    stats = scheduler_service.get_schedule_statistics(session, schedule_id)
    if not stats:
        raise HTTPException(status_code=404, detail="Schedule not found")
    return stats


@router.post("/validate-constraints", dependencies=[Depends(get_current_active_superuser)])
def validate_constraints(
    *,
    session: SessionDep,
    year: int = Query(..., ge=2020, le=2100),
    month: int = Query(..., ge=1, le=12)
) -> Any:
    """스케줄링 제약 조건 검증"""
    validations = scheduler_service.validate_schedule_constraints(
        session, year, month
    )
    return validations


@router.get("/{schedule_id}/nurse/{nurse_id}", dependencies=[Depends(get_current_active_superuser)])
def get_nurse_schedule(
    schedule_id: UUID,
    nurse_id: UUID,
    session: SessionDep
) -> Any:
    """특정 간호사의 스케줄 조회"""
    assignments = schedule_crud.get_assignments_by_nurse(
        session, schedule_id, nurse_id
    )
    if not assignments:
        raise HTTPException(
            status_code=404,
            detail="No assignments found for this nurse in this schedule"
        )
    return {"nurse_id": nurse_id, "assignments": assignments}
