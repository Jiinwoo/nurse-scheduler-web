from typing import List, Optional
from uuid import UUID
from sqlmodel import select
from sqlmodel import Session
from app.models import Nurse, NurseCreate, NurseUpdate, RoleType


def create_nurse(
        session: Session,
        nurse_create: NurseCreate
) -> Nurse:
    """간호사 생성"""
    db_nurse = Nurse.model_validate(nurse_create)
    session.add(db_nurse)
    session.commit()
    session.refresh(db_nurse)
    return db_nurse


def get_nurse(
        session: Session,
        nurse_id: UUID
) -> Optional[Nurse]:
    """ID로 간호사 조회"""
    statement = select(Nurse).where(Nurse.id == nurse_id)
    result = session.exec(statement)
    return result.first()


def get_nurse_by_name(
        session: Session,
        name: str
) -> Optional[Nurse]:
    """이름으로 간호사 조회"""
    statement = select(Nurse).where(Nurse.name == name)
    result = session.exec(statement)
    return result.first()


def get_nurses(
        session: Session,
        skip: int = 0,
        limit: int = 100,
        team: Optional[str] = None,
        role: Optional[RoleType] = None,
        night_possible: Optional[bool] = None,
        is_active: bool = True
) -> List[Nurse]:
    """간호사 목록 조회 (필터링 가능)"""
    statement = select(Nurse)

    # 필터 조건 추가
    if team:
        statement = statement.where(Nurse.team == team)
    if role:
        statement = statement.where(Nurse.role == role)
    if night_possible:
        statement = statement.where(Nurse.night_possible == night_possible)

    # 기본적으로 active 상태만 조회
    statement = statement.where(Nurse.is_active == is_active)

    # 페이지네이션
    statement = statement.offset(skip).limit(limit)

    result = session.exec(statement)
    return result.all()


def update_nurse(
        session: Session,
        nurse_id: UUID,
        nurse_update: NurseUpdate
) -> Optional[Nurse]:
    """간호사 정보 수정"""
    db_nurse = get_nurse(session, nurse_id)
    if not db_nurse:
        return None

    nurse_data = nurse_update.model_dump(exclude_unset=True)
    for key, value in nurse_data.items():
        setattr(db_nurse, key, value)

    # updated_at 갱신
    from datetime import date
    db_nurse.updated_at = date.today()

    session.add(db_nurse)
    session.commit()
    session.refresh(db_nurse)
    return db_nurse


def delete_nurse(
        session: Session,
        nurse_id: UUID,
        hard_delete: bool = False
) -> bool:
    """간호사 삭제 (기본: soft delete)"""
    db_nurse = get_nurse(session, nurse_id)
    if not db_nurse:
        return False

    if hard_delete:
        session.delete(db_nurse)
    else:
        # Soft delete
        db_nurse.is_active = False
        from datetime import date
        db_nurse.updated_at = date.today()
        session.add(db_nurse)

    session.commit()
    return True


def bulk_create_nurses(
        session: Session,
        nurses_data: List[NurseCreate]
) -> List[Nurse]:
    """간호사 일괄 생성 (CSV 임포트용)"""
    db_nurses = []
    for nurse_data in nurses_data:
        # 이미 존재하는 이름인지 확인
        existing = get_nurse_by_name(session, nurse_data.name)
        if existing:
            # 이미 존재하면 업데이트
            nurse_update = NurseUpdate(**nurse_data.model_dump())
            updated = update_nurse(session, existing.id, nurse_update)
            db_nurses.append(updated)
        else:
            # 새로 생성
            db_nurse = Nurse.model_validate(nurse_data)
            session.add(db_nurse)
            db_nurses.append(db_nurse)

    session.commit()
    for nurse in db_nurses:
        session.refresh(nurse)

    return db_nurses


def count_nurses(
        session: Session,
        team: Optional[str] = None,
        role: Optional[RoleType] = None,
        night_possible: Optional[bool] = None,
        is_active: bool = True
) -> int:
    """간호사 수 카운트"""
    statement = select(Nurse)

    if team is not None:
        statement = statement.where(Nurse.team == team)
    if role is not None:
        statement = statement.where(Nurse.role == role)
    if night_possible is not None:
        statement = statement.where(Nurse.night_possible == night_possible)

    statement = statement.where(Nurse.is_active == is_active)

    result = session.exec(statement)
    return len(result.all())
