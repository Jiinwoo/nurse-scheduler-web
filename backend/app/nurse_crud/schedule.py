from datetime import date
from uuid import UUID

from sqlmodel import Session, select

from app.models import (
    Schedule,
    ScheduleAssignment,
    ScheduleAssignmentCreate,
    ScheduleCreate,
    ScheduleStatus,
    ShiftType,
)


def create_schedule(
    session: Session, schedule_create: ScheduleCreate, created_by: UUID | None = None
) -> Schedule:
    """스케줄 생성"""
    db_schedule = Schedule(
        year=schedule_create.year,
        month=schedule_create.month,
        holidays=schedule_create.holidays,
        holidays_over=schedule_create.holidays_over,
        status=schedule_create.status,
        created_by=created_by,
    )
    session.add(db_schedule)
    session.commit()
    session.refresh(db_schedule)
    return db_schedule


def get_schedule(session: Session, schedule_id: UUID) -> Schedule | None:
    """ID로 스케줄 조회"""
    statement = select(Schedule).where(Schedule.id == schedule_id)
    result = session.exec(statement)
    return result.first()


def get_schedules(
    session: Session,
    year: int | None = None,
    month: int | None = None,
    status: ScheduleStatus | None = None,
    skip: int = 0,
    limit: int = 100,
) -> list[Schedule]:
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
    session: Session, schedule_id: UUID, status: ScheduleStatus
) -> Schedule | None:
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
    session: Session, schedule_id: UUID, assignments: list[ScheduleAssignmentCreate]
) -> list[ScheduleAssignment]:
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
            shift_type=assignment_data.shift_type,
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
    assignments_dict: dict[str, dict[date, ShiftType]],
    nurse_name_to_id: dict[str, UUID],
) -> list[ScheduleAssignment]:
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
                shift_type=shift_type,
            )
            assignments.append(assignment)

    return save_assignments(session, schedule_id, assignments)


def get_assignments(session: Session, schedule_id: UUID) -> list[ScheduleAssignment]:
    """특정 스케줄의 모든 배정 조회"""
    statement = (
        select(ScheduleAssignment)
        .where(ScheduleAssignment.schedule_id == schedule_id)
        .order_by(ScheduleAssignment.assignment_date, ScheduleAssignment.nurse_id)
    )
    result = session.exec(statement)
    return result.all()


def get_assignments_by_nurse(
    session: Session, schedule_id: UUID, nurse_id: UUID
) -> list[ScheduleAssignment]:
    """특정 스케줄에서 특정 간호사의 배정 조회"""
    statement = (
        select(ScheduleAssignment)
        .where(
            ScheduleAssignment.schedule_id == schedule_id,
            ScheduleAssignment.nurse_id == nurse_id,
        )
        .order_by(ScheduleAssignment.assignment_date)
    )
    result = session.exec(statement)
    return result.all()


def get_assignments_by_date(
    session: Session, schedule_id: UUID, assignment_date: date
) -> list[ScheduleAssignment]:
    """특정 스케줄의 특정 날짜 배정 조회"""
    statement = select(ScheduleAssignment).where(
        ScheduleAssignment.schedule_id == schedule_id,
        ScheduleAssignment.assignment_date == assignment_date,
    )
    result = session.exec(statement)
    return result.all()


def delete_schedule(session: Session, schedule_id: UUID) -> bool:
    """스케줄 삭제 (관련 배정도 cascade 삭제됨)"""
    db_schedule = get_schedule(session, schedule_id)
    if not db_schedule:
        return False

    session.delete(db_schedule)
    session.commit()
    return True


def delete_assignments(session: Session, schedule_id: UUID) -> int:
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
    year: int | None = None,
    month: int | None = None,
    status: ScheduleStatus | None = None,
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


def get_latest_schedule(session: Session, year: int, month: int) -> Schedule | None:
    """특정 년월의 가장 최근 스케줄 조회"""
    statement = (
        select(Schedule)
        .where(Schedule.year == year, Schedule.month == month)
        .order_by(Schedule.created_at.desc())
        .limit(1)
    )

    result = session.exec(statement)
    return result.first()


def update_assignment(
    session: Session,
    schedule_id: UUID,
    nurse_id: UUID,
    assignment_date: date,
    new_shift_type: ShiftType,
) -> ScheduleAssignment | None:
    """특정 배정의 shift_type 업데이트 (DRAFT 상태만 수정 가능)"""
    # 스케줄 상태 확인
    schedule = get_schedule(session, schedule_id)
    if not schedule:
        return None

    if schedule.status != ScheduleStatus.DRAFT:
        return None  # DRAFT 상태가 아니면 수정 불가

    # 해당 배정 찾기
    statement = select(ScheduleAssignment).where(
        ScheduleAssignment.schedule_id == schedule_id,
        ScheduleAssignment.nurse_id == nurse_id,
        ScheduleAssignment.assignment_date == assignment_date,
    )
    result = session.exec(statement)
    assignment = result.first()

    if not assignment:
        return None

    # shift_type 업데이트
    assignment.shift_type = new_shift_type
    session.add(assignment)
    session.commit()
    session.refresh(assignment)

    return assignment


def bulk_update_assignments(
    session: Session,
    schedule_id: UUID,
    updates: list[tuple[UUID, date, ShiftType]],
) -> list[ScheduleAssignment] | None:
    """여러 배정을 한 번에 업데이트 (DRAFT 상태만 수정 가능, 트랜잭션 처리)"""
    # 스케줄 상태 확인
    schedule = get_schedule(session, schedule_id)
    if not schedule:
        return None

    if schedule.status != ScheduleStatus.DRAFT:
        return None  # DRAFT 상태가 아니면 수정 불가

    updated_assignments = []

    try:
        for nurse_id, assignment_date, new_shift_type in updates:
            # 해당 배정 찾기
            statement = select(ScheduleAssignment).where(
                ScheduleAssignment.schedule_id == schedule_id,
                ScheduleAssignment.nurse_id == nurse_id,
                ScheduleAssignment.assignment_date == assignment_date,
            )
            result = session.exec(statement)
            assignment = result.first()

            if not assignment:
                # 배정을 찾을 수 없으면 롤백
                session.rollback()
                return None

            # shift_type 업데이트
            assignment.shift_type = new_shift_type
            session.add(assignment)
            updated_assignments.append(assignment)

        # 모든 업데이트가 성공하면 커밋
        session.commit()

        # 업데이트된 배정들을 refresh
        for assignment in updated_assignments:
            session.refresh(assignment)

        return updated_assignments

    except Exception:
        # 오류 발생 시 롤백
        session.rollback()
        return None
