from typing import List, Optional
from uuid import UUID
from datetime import date
from sqlmodel import select
from sqlmodel import Session
from app.models import ShiftRequest, ShiftRequestCreate, ShiftType


def create_shift_request(
    session: Session,
    request_create: ShiftRequestCreate
) -> ShiftRequest:
    """희망 근무 요청 생성"""
    db_request = ShiftRequest.model_validate(request_create)
    session.add(db_request)
    session.commit()
    session.refresh(db_request)
    return db_request


def get_shift_request(
    session: Session,
    request_id: UUID
) -> Optional[ShiftRequest]:
    """ID로 희망 근무 요청 조회"""
    statement = select(ShiftRequest).where(ShiftRequest.id == request_id)
    result = session.exec(statement)
    return result.first()


def get_requests_by_month(
    session: Session,
    year: int,
    month: int,
    nurse_id: Optional[UUID] = None
) -> List[ShiftRequest]:
    """월별 희망 근무 요청 조회"""
    # 해당 월의 시작일과 종료일 계산
    start_date = date(year, month, 1)
    if month == 12:
        end_date = date(year + 1, 1, 1)
    else:
        end_date = date(year, month + 1, 1)

    statement = select(ShiftRequest).where(
        ShiftRequest.request_date >= start_date,
        ShiftRequest.request_date < end_date
    )

    if nurse_id:
        statement = statement.where(ShiftRequest.nurse_id == nurse_id)

    result = session.exec(statement)
    return result.all()


def get_requests_by_nurse(
    session: Session,
    nurse_id: UUID,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None
) -> List[ShiftRequest]:
    """특정 간호사의 희망 근무 요청 조회"""
    statement = select(ShiftRequest).where(ShiftRequest.nurse_id == nurse_id)

    if start_date:
        statement = statement.where(ShiftRequest.request_date >= start_date)
    if end_date:
        statement = statement.where(ShiftRequest.request_date <= end_date)

    statement = statement.order_by(ShiftRequest.request_date)

    result = session.exec(statement)
    return result.all()


def bulk_create_requests(
    session: Session,
    requests: List[ShiftRequestCreate]
) -> List[ShiftRequest]:
    """희망 근무 요청 일괄 생성"""
    db_requests = []

    for request_data in requests:
        # 동일한 날짜에 대한 기존 요청 확인 및 삭제
        existing = get_request_by_nurse_and_date(
            session,
            request_data.nurse_id,
            request_data.request_date
        )
        if existing:
            session.delete(existing)

        # 새 요청 생성
        db_request = ShiftRequest.model_validate(request_data)
        session.add(db_request)
        db_requests.append(db_request)

    session.commit()
    for request in db_requests:
        session.refresh(request)

    return db_requests


def get_request_by_nurse_and_date(
    session: Session,
    nurse_id: UUID,
    request_date: date
) -> Optional[ShiftRequest]:
    """특정 간호사의 특정 날짜 요청 조회"""
    statement = select(ShiftRequest).where(
        ShiftRequest.nurse_id == nurse_id,
        ShiftRequest.request_date == request_date
    )
    result = session.exec(statement)
    return result.first()


def delete_shift_request(
    session: Session,
    request_id: UUID
) -> bool:
    """희망 근무 요청 삭제"""
    db_request = get_shift_request(session, request_id)
    if not db_request:
        return False

    session.delete(db_request)
    session.commit()
    return True


def delete_requests_by_month(
    session: Session,
    year: int,
    month: int,
    nurse_id: Optional[UUID] = None
) -> int:
    """월 단위로 희망 근무 요청 삭제"""
    requests = get_requests_by_month(session, year, month, nurse_id)

    count = 0
    for request in requests:
        session.delete(request)
        count += 1

    session.commit()
    return count


def update_shift_request(
    session: Session,
    request_id: UUID,
    new_shift_type: ShiftType
) -> Optional[ShiftRequest]:
    """희망 근무 요청 수정"""
    db_request = get_shift_request(session, request_id)
    if not db_request:
        return None

    db_request.shift_type = new_shift_type
    session.add(db_request)
    session.commit()
    session.refresh(db_request)
    return db_request
