from typing import List, Optional
from uuid import UUID
from datetime import date
from sqlmodel import select
from sqlmodel import Session
from app.models import PreviousShift, PreviousShiftCreate, ShiftType, Schedule, ScheduleAssignment


def create_previous_shift(
    session: Session,
    shift_create: PreviousShiftCreate
) -> PreviousShift:
    """이전 근무 기록 생성"""
    db_shift = PreviousShift.model_validate(shift_create)
    session.add(db_shift)
    session.commit()
    session.refresh(db_shift)
    return db_shift


def get_previous_shift(
    session: Session,
    shift_id: UUID
) -> Optional[PreviousShift]:
    """ID로 이전 근무 조회"""
    statement = select(PreviousShift).where(PreviousShift.id == shift_id)
    result = session.exec(statement)
    return result.first()


def get_previous_shifts_by_month(
    session: Session,
    year: int,
    month: int
) -> List[PreviousShift]:
    """특정 월의 이전 근무 기록 조회"""
    month_year = f"{year:04d}-{month:02d}"
    statement = select(PreviousShift).where(PreviousShift.month_year == month_year)
    result = session.exec(statement)
    return result.all()


def get_previous_shifts_by_nurse(
    session: Session,
    nurse_id: UUID,
    month_year: Optional[str] = None
) -> List[PreviousShift]:
    """특정 간호사의 이전 근무 기록 조회"""
    statement = select(PreviousShift).where(PreviousShift.nurse_id == nurse_id)

    if month_year:
        statement = statement.where(PreviousShift.month_year == month_year)

    statement = statement.order_by(PreviousShift.shift_date)

    result = session.exec(statement)
    return result.all()


def get_last_days_of_month(
    session: Session,
    year: int,
    month: int,
    days: int = 5
) -> List[PreviousShift]:
    """이전 달의 마지막 N일 근무 기록 조회"""
    month_year = f"{year:04d}-{month:02d}"

    # 해당 월의 마지막 날짜 계산
    if month == 12:
        next_month = 1
        next_year = year + 1
    else:
        next_month = month + 1
        next_year = year

    last_date = date(next_year, next_month, 1) - date.resolution
    start_date = date(last_date.year, last_date.month, max(1, last_date.day - days + 1))

    statement = select(PreviousShift).where(
        PreviousShift.month_year == month_year,
        PreviousShift.shift_date >= start_date,
        PreviousShift.shift_date <= last_date
    ).order_by(PreviousShift.shift_date)

    result = session.exec(statement)
    return result.all()


def import_from_schedule(
    session: Session,
    schedule_id: UUID
) -> List[PreviousShift]:
    """완료된 스케줄에서 이전 근무 기록 가져오기"""
    # 스케줄 조회
    schedule_statement = select(Schedule).where(Schedule.id == schedule_id)
    schedule_result = session.exec(schedule_statement)
    schedule = schedule_result.first()

    if not schedule:
        return []

    # 해당 스케줄의 모든 배정 조회
    assignments_statement = select(ScheduleAssignment).where(
        ScheduleAssignment.schedule_id == schedule_id
    )
    assignments_result = session.exec(assignments_statement)
    assignments = assignments_result.all()

    # month_year 형식 생성
    month_year = f"{schedule.year:04d}-{schedule.month:02d}"

    # 기존 해당 월 데이터 삭제
    delete_by_month(session, schedule.year, schedule.month)

    # 새로운 이전 근무 기록 생성
    previous_shifts = []
    for assignment in assignments:
        shift_data = PreviousShiftCreate(
            nurse_id=assignment.nurse_id,
            shift_date=assignment.assignment_date,
            shift_type=assignment.shift_type,
            month_year=month_year
        )
        db_shift = PreviousShift.model_validate(shift_data)
        session.add(db_shift)
        previous_shifts.append(db_shift)

    session.commit()
    for shift in previous_shifts:
        session.refresh(shift)

    return previous_shifts


def bulk_create_previous_shifts(
    session: Session,
    shifts: List[PreviousShiftCreate]
) -> List[PreviousShift]:
    """이전 근무 기록 일괄 생성"""
    db_shifts = []

    for shift_data in shifts:
        # 중복 확인 (같은 간호사, 같은 날짜)
        existing = get_by_nurse_and_date(
            session,
            shift_data.nurse_id,
            shift_data.shift_date
        )
        if existing:
            session.delete(existing)

        # 새 기록 생성
        db_shift = PreviousShift.model_validate(shift_data)
        session.add(db_shift)
        db_shifts.append(db_shift)

    session.commit()
    for shift in db_shifts:
        session.refresh(shift)

    return db_shifts


def get_by_nurse_and_date(
    session: Session,
    nurse_id: UUID,
    shift_date: date
) -> Optional[PreviousShift]:
    """특정 간호사의 특정 날짜 이전 근무 조회"""
    statement = select(PreviousShift).where(
        PreviousShift.nurse_id == nurse_id,
        PreviousShift.shift_date == shift_date
    )
    result = session.exec(statement)
    return result.first()


def delete_previous_shift(
    session: Session,
    shift_id: UUID
) -> bool:
    """이전 근무 기록 삭제"""
    db_shift = get_previous_shift(session, shift_id)
    if not db_shift:
        return False

    session.delete(db_shift)
    session.commit()
    return True


def delete_by_month(
    session: Session,
    year: int,
    month: int
) -> int:
    """특정 월의 모든 이전 근무 기록 삭제"""
    shifts = get_previous_shifts_by_month(session, year, month)

    count = 0
    for shift in shifts:
        session.delete(shift)
        count += 1

    session.commit()
    return count
