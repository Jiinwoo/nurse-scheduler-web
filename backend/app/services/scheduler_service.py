"""스케줄러 서비스 어댑터"""
from typing import List, Optional, Dict
from uuid import UUID
from datetime import date
from sqlmodel import Session

from app.services.scheduler_engine import NurseScheduler
# from app.services.scheduler_copy import NurseScheduler
from app.models import (
    Schedule, ScheduleCreate, ScheduleStatus,
    Nurse, ShiftRequest, PreviousShift
)
from app.nurse_crud import nurse as nurse_crud
from app.nurse_crud import shift_request as shift_request_crud
from app.nurse_crud import previous_shift as previous_shift_crud
from app.nurse_crud import schedule as schedule_crud

from app.services.data_converters import (
    db_nurse_to_scheduler,
    db_request_to_scheduler_with_nurse,
    db_previous_to_scheduler_with_nurse,
    scheduler_result_to_db_assignments,
    build_nurse_name_to_id_map,
    build_nurse_id_to_name_map
)


def generate_schedule(
        session: Session,
        year: int,
        month: int,
        holidays: int,
        holidays_over: int = 3,
        num_solutions: int = 1,
        reduced_acting_dates: Optional[List[int]] = None,
        created_by: Optional[UUID] = None
) -> List[Schedule]:
    """스케줄 생성 - DB 데이터를 기반으로 스케줄러 실행"""

    # 1. DB에서 필요한 데이터 조회
    # 1.1. 간호사 목록 조회 (활성 상태만)
    db_nurses = nurse_crud.get_nurses(session, is_active=True)
    if not db_nurses:
        raise ValueError("No active nurses found")

    # 1.2. 해당 월의 희망 근무 요청 조회
    db_shift_requests = shift_request_crud.get_requests_by_month(
        session, year, month
    )

    # 1.3. 이전 달의 근무 기록 조회 (마지막 5일)
    prev_month = month - 1 if month > 1 else 12
    prev_year = year if month > 1 else year - 1
    db_previous_shifts = previous_shift_crud.get_last_days_of_month(
        session, prev_year, prev_month, days=5
    )

    # 2. 간호사 이름/ID 매핑 생성
    nurse_name_to_id = build_nurse_name_to_id_map(db_nurses)
    nurse_id_to_name = build_nurse_id_to_name_map(db_nurses)

    # 3. DB 데이터를 스케줄러 형식으로 변환
    # 3.1. 간호사 목록 변환
    scheduler_nurses = [db_nurse_to_scheduler(nurse) for nurse in db_nurses]

    # 3.2. 희망 근무 요청 변환
    scheduler_requests = []
    for db_request in db_shift_requests:
        nurse_name = nurse_id_to_name.get(db_request.nurse_id)
        if nurse_name:
            scheduler_requests.append(
                db_request_to_scheduler_with_nurse(db_request, nurse_name)
            )

    # 3.3. 이전 근무 기록 변환
    scheduler_previous = []
    for db_prev in db_previous_shifts:
        nurse_name = nurse_id_to_name.get(db_prev.nurse_id)
        if nurse_name:
            scheduler_previous.append(
                db_previous_to_scheduler_with_nurse(db_prev, nurse_name)
            )

    # 4. 기본 검증
    night_capable_nurses = [n for n in scheduler_nurses if n.night_possible]
    senior_night_nurses = [n for n in night_capable_nurses if n.is_senior]

    if len(night_capable_nurses) < 3:
        raise ValueError(
            f"Not enough night-capable nurses. Required: 3, Found: {len(night_capable_nurses)}"
        )

    if len(senior_night_nurses) < 1:
        raise ValueError("No senior night-capable nurses found (5+ years experience)")

    # 5. 스케줄러 실행
    scheduler = NurseScheduler()
    scheduler_results = scheduler.create_schedule(
        nurses=scheduler_nurses,
        year=year,
        month=month,
        holidays=holidays,
        holidays_over=holidays_over,
        previous_shifts=scheduler_previous,
        shift_requests=scheduler_requests,
        num_solutions=num_solutions,
        reduced_acting_dates=reduced_acting_dates
    )
    if not scheduler_results:
        raise ValueError("No feasible schedule found. Try adjusting constraints.")

    # 6. 결과를 DB에 저장
    saved_schedules = []

    for i, scheduler_result in enumerate(scheduler_results):
        # 6.1. Schedule 생성
        schedule_create = ScheduleCreate(
            year=year,
            month=month,
            holidays=holidays,
            holidays_over=holidays_over,
            status=ScheduleStatus.DRAFT,
            num_solutions=1  # 각 솔루션은 개별 스케줄로 저장
        )
        db_schedule = schedule_crud.create_schedule(
            session, schedule_create, created_by
        )
        # 6.2. ScheduleAssignment 생성
        assignments = scheduler_result_to_db_assignments(
            scheduler_result,
            db_schedule.id,
            nurse_name_to_id
        )

        schedule_crud.save_assignments(session, db_schedule.id, assignments)

        saved_schedules.append(db_schedule)

    return saved_schedules


def validate_schedule_constraints(
        session: Session,
        year: int,
        month: int
) -> Dict[str, bool]:
    """스케줄링 제약 조건 검증"""

    # 간호사 데이터 조회
    db_nurses = nurse_crud.get_nurses(session, is_active=True)

    # 스케줄러 형식으로 변환
    scheduler_nurses = [db_nurse_to_scheduler(nurse) for nurse in db_nurses]

    # 각 제약 조건 검증
    validations = {
        "minimum_nurses": len(scheduler_nurses) >= 15,
        "night_capable_nurses": len([n for n in scheduler_nurses if n.night_possible]) >= 3,
        "senior_night_nurses": len([n for n in scheduler_nurses if n.night_possible and n.is_senior]) >= 1,
        "charge_nurses": len([n for n in scheduler_nurses if n.role.value == "charge"]) >= 3,
        "acting_nurses": len([n for n in scheduler_nurses if n.role.value == "acting"]) >= 2,
    }

    return validations


def get_schedule_statistics(
        session: Session,
        schedule_id: UUID
) -> Dict:
    """스케줄 통계 정보 조회"""

    # 스케줄과 배정 정보 조회
    schedule = schedule_crud.get_schedule(session, schedule_id)
    if not schedule:
        return {}

    assignments = schedule_crud.get_assignments(session, schedule_id)

    # 간호사별 통계 계산
    nurse_stats = {}
    for assignment in assignments:
        nurse_id = assignment.nurse_id
        if nurse_id not in nurse_stats:
            nurse_stats[nurse_id] = {
                "total_days": 0,
                "day_shifts": 0,
                "evening_shifts": 0,
                "night_shifts": 0,
                "off_days": 0
            }

        nurse_stats[nurse_id]["total_days"] += 1

        if assignment.shift_type == "D":
            nurse_stats[nurse_id]["day_shifts"] += 1
        elif assignment.shift_type == "E":
            nurse_stats[nurse_id]["evening_shifts"] += 1
        elif assignment.shift_type == "N":
            nurse_stats[nurse_id]["night_shifts"] += 1
        elif assignment.shift_type == "O":
            nurse_stats[nurse_id]["off_days"] += 1

    return {
        "schedule_id": str(schedule_id),
        "year": schedule.year,
        "month": schedule.month,
        "total_assignments": len(assignments),
        "nurse_statistics": nurse_stats
    }
