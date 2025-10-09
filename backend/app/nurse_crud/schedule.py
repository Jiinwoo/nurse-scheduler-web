from typing import List, Optional, Dict
from uuid import UUID
from datetime import date
from sqlmodel import select
from sqlmodel import Session
from app.models import (
    Schedule, ScheduleCreate, ScheduleUpdate, ScheduleStatus,
    ScheduleAssignment, ScheduleAssignmentCreate, ShiftType
)


def create_schedule(
        session: Session,
        schedule_create: ScheduleCreate,
        created_by: Optional[UUID] = None
) -> Schedule:
    """스케줄 생성"""
    db_schedule = Schedule(
        year=schedule_create.year,
        month=schedule_create.month,
        holidays=schedule_create.holidays,
        holidays_over=schedule_create.holidays_over,
        status=schedule_create.status,
        created_by=created_by
    )
    session.add(db_schedule)
    session.commit()
    session.refresh(db_schedule)
    print("=====================")
    return db_schedule


def get_schedule(
        session: Session,
        schedule_id: UUID
) -> Optional[Schedule]:
    """ID로 스케줄 조회"""
    statement = select(Schedule).where(Schedule.id == schedule_id)
    result = session.exec(statement)
    return result.first()


def get_schedules(
        session: Session,
        year: Optional[int] = None,
        month: Optional[int] = None,
        status: Optional[ScheduleStatus] = None,
        skip: int = 0,
        limit: int = 100
) -> List[Schedule]:
    """스케줄 목록 조회"""
    statement = select(Schedule)

    if year is not None:
        statement = statement.where(Schedule.year == year)
    if month is not None:
        statement = statement.where(Schedule.month == month)
    if status is not None:
        statement = statement.where(Schedule.status == status)

    statement = statement.order_by(Schedule.created_at.desc())
    statement = statement.offset(skip).limit(limit)

    result = session.exec(statement)
    return result.all()


def update_schedule_status(
        session: Session,
        schedule_id: UUID,
        status: ScheduleStatus
) -> Optional[Schedule]:
    """스케줄 상태 변경"""
    db_schedule = get_schedule(session, schedule_id)
    if not db_schedule:
        return None

    db_schedule.status = status
    session.add(db_schedule)
    session.commit()
    session.refresh(db_schedule)
    return db_schedule


def save_assignments(
        session: Session,
        schedule_id: UUID,
        assignments: List[ScheduleAssignmentCreate]
) -> List[ScheduleAssignment]:
    """스케줄 배정 결과 저장"""
    # 기존 배정 삭제
    delete_assignments(session, schedule_id)

    # 새 배정 생성
    db_assignments = []
    for assignment_data in assignments:
        db_assignment = ScheduleAssignment(
            schedule_id=schedule_id,
            nurse_id=assignment_data.nurse_id,
            assignment_date=assignment_data.assignment_date,
            shift_type=assignment_data.shift_type
        )
        session.add(db_assignment)
        db_assignments.append(db_assignment)

    session.commit()
    for assignment in db_assignments:
        session.refresh(assignment)

    return db_assignments


def save_assignments_from_dict(
        session: Session,
        schedule_id: UUID,
        assignments_dict: Dict[str, Dict[date, ShiftType]],
        nurse_name_to_id: Dict[str, UUID]
) -> List[ScheduleAssignment]:
    """딕셔너리 형태의 배정 결과를 저장"""
    assignments = []
    for nurse_name, date_shifts in assignments_dict.items():
        nurse_id = nurse_name_to_id.get(nurse_name)
        if not nurse_id:
            continue

        for assignment_date, shift_type in date_shifts.items():
            assignment = ScheduleAssignmentCreate(
                schedule_id=schedule_id,
                nurse_id=nurse_id,
                assignment_date=assignment_date,
                shift_type=shift_type
            )
            assignments.append(assignment)

    return save_assignments(session, schedule_id, assignments)


def get_assignments(
        session: Session,
        schedule_id: UUID
) -> List[ScheduleAssignment]:
    """특정 스케줄의 모든 배정 조회"""
    statement = select(ScheduleAssignment).where(
        ScheduleAssignment.schedule_id == schedule_id
    ).order_by(
        ScheduleAssignment.assignment_date,
        ScheduleAssignment.nurse_id
    )
    result = session.exec(statement)
    return result.all()


def get_assignments_by_nurse(
        session: Session,
        schedule_id: UUID,
        nurse_id: UUID
) -> List[ScheduleAssignment]:
    """특정 스케줄에서 특정 간호사의 배정 조회"""
    statement = select(ScheduleAssignment).where(
        ScheduleAssignment.schedule_id == schedule_id,
        ScheduleAssignment.nurse_id == nurse_id
    ).order_by(ScheduleAssignment.assignment_date)
    result = session.exec(statement)
    return result.all()


def get_assignments_by_date(
        session: Session,
        schedule_id: UUID,
        assignment_date: date
) -> List[ScheduleAssignment]:
    """특정 스케줄의 특정 날짜 배정 조회"""
    statement = select(ScheduleAssignment).where(
        ScheduleAssignment.schedule_id == schedule_id,
        ScheduleAssignment.assignment_date == assignment_date
    )
    result = session.exec(statement)
    return result.all()


def delete_schedule(
        session: Session,
        schedule_id: UUID
) -> bool:
    """스케줄 삭제 (관련 배정도 cascade 삭제됨)"""
    db_schedule = get_schedule(session, schedule_id)
    if not db_schedule:
        return False

    session.delete(db_schedule)
    session.commit()
    return True


def delete_assignments(
        session: Session,
        schedule_id: UUID
) -> int:
    """특정 스케줄의 모든 배정 삭제"""
    assignments = get_assignments(session, schedule_id)

    count = 0
    for assignment in assignments:
        session.delete(assignment)
        count += 1

    session.commit()
    return count


def count_schedules(
        session: Session,
        year: Optional[int] = None,
        month: Optional[int] = None,
        status: Optional[ScheduleStatus] = None
) -> int:
    """스케줄 수 카운트"""
    statement = select(Schedule)

    if year is not None:
        statement = statement.where(Schedule.year == year)
    if month is not None:
        statement = statement.where(Schedule.month == month)
    if status is not None:
        statement = statement.where(Schedule.status == status)

    result = session.exec(statement)
    return len(result.all())


def get_latest_schedule(
        session: Session,
        year: int,
        month: int
) -> Optional[Schedule]:
    """특정 년월의 가장 최근 스케줄 조회"""
    statement = select(Schedule).where(
        Schedule.year == year,
        Schedule.month == month
    ).order_by(Schedule.created_at.desc()).limit(1)

    result = session.exec(statement)
    return result.first()
