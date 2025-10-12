from typing import List, Optional, Any
from uuid import UUID
from fastapi import APIRouter, HTTPException, Depends, UploadFile, File, Query
import csv
import io

from app.api.deps import SessionDep, get_current_active_superuser
from app.models import (
    User, Message, NursePublic, NursesPublic, NurseCreate,
    NurseUpdate, BulkNurseCreate, RoleType
)
from app.nurse_crud import nurse as nurse_crud

router = APIRouter()


@router.post("/", response_model=NursePublic)
def create_nurse(
        *,
        session: SessionDep,
        nurse_in: NurseCreate,
        current_user: User = Depends(get_current_active_superuser)
) -> Any:
    """간호사 등록"""
    # 이름 중복 확인
    existing = nurse_crud.get_nurse_by_name(session, nurse_in.name)
    if existing:
        raise HTTPException(
            status_code=400,
            detail=f"Nurse with name '{nurse_in.name}' already exists"
        )

    nurse = nurse_crud.create_nurse(session, nurse_in)
    return nurse


@router.get("/", dependencies=[Depends(get_current_active_superuser)], response_model=NursesPublic)
def read_nurses(
        session: SessionDep,
        skip: int = Query(0, ge=0),
        limit: int = Query(100, ge=1, le=100),
        team: Optional[str] = None,
        role: Optional[RoleType] = None,
        night_possible: Optional[bool] = None,
        is_active: bool = True
) -> Any:
    """간호사 목록 조회"""
    nurses = nurse_crud.get_nurses(
        session,
        skip=skip,
        limit=limit,
        team=team,
        role=role,
        night_possible=night_possible,
        is_active=is_active
    )
    count = nurse_crud.count_nurses(
        session,
        team=team,
        role=role,
        night_possible=night_possible,
        is_active=is_active
    )

    return NursesPublic(data=nurses, count=count)


@router.get("/{nurse_id}", dependencies=[Depends(get_current_active_superuser)], response_model=NursePublic)
def read_nurse(
        nurse_id: UUID,
        session: SessionDep
) -> Any:
    """특정 간호사 조회"""
    nurse = nurse_crud.get_nurse(session, nurse_id)
    if not nurse:
        raise HTTPException(status_code=404, detail="Nurse not found")
    return nurse


@router.put("/{nurse_id}", response_model=NursePublic)
def update_nurse(
        *,
        session: SessionDep,
        nurse_id: UUID,
        nurse_in: NurseUpdate,
        current_user: User = Depends(get_current_active_superuser)
) -> Any:
    """간호사 정보 수정"""
    # 이름 변경 시 중복 확인
    if nurse_in.name:
        existing = nurse_crud.get_nurse_by_name(session, nurse_in.name)
        if existing and existing.id != nurse_id:
            raise HTTPException(
                status_code=400,
                detail=f"Nurse with name '{nurse_in.name}' already exists"
            )

    nurse = nurse_crud.update_nurse(session, nurse_id, nurse_in)
    if not nurse:
        raise HTTPException(status_code=404, detail="Nurse not found")
    return nurse


@router.delete("/{nurse_id}")
def delete_nurse(
        *,
        session: SessionDep,
        nurse_id: UUID,
        hard_delete: bool = False,
        current_user: User = Depends(get_current_active_superuser)
) -> Message:
    """간호사 삭제 (기본: soft delete)"""
    success = nurse_crud.delete_nurse(session, nurse_id, hard_delete)
    if not success:
        raise HTTPException(status_code=404, detail="Nurse not found")
    return Message(message="Nurse deleted successfully")


@router.post("/import", response_model=NursesPublic)
def import_nurses(
        *,
        session: SessionDep,
        file: UploadFile = File(...),
        current_user: User = Depends(get_current_active_superuser)
) -> Any:
    """CSV 파일에서 간호사 일괄 등록"""
    if not file.filename.endswith('.csv'):
        raise HTTPException(status_code=400, detail="File must be CSV format")

    contents = file.file.read()
    csv_text = contents.decode('utf-8')
    csv_reader = csv.DictReader(io.StringIO(csv_text))

    nurses_to_create = []
    for row in csv_reader:
        # CSV 컬럼 매핑
        # expected columns: name, experience, team, night_possible, role
        try:
            nurse_data = NurseCreate(
                name=row['name'],
                experience=int(row['experience']),
                team=row['team'],
                night_possible=row['night_possible'].lower() in ['true', '1', 'yes'],
                role=RoleType(row['role'])
            )
            nurses_to_create.append(nurse_data)
        except (KeyError, ValueError) as e:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid CSV format or data: {str(e)}"
            )

    if not nurses_to_create:
        raise HTTPException(status_code=400, detail="No valid nurses data in CSV")

    nurses = nurse_crud.bulk_create_nurses(session, nurses_to_create)
    return NursesPublic(data=nurses, count=len(nurses))


@router.post("/bulk", response_model=NursesPublic)
def bulk_create_nurses(
        *,
        session: SessionDep,
        nurses_in: BulkNurseCreate,
        current_user: User = Depends(get_current_active_superuser)
) -> Any:
    """간호사 일괄 등록 (JSON)"""
    nurses = nurse_crud.bulk_create_nurses(session, nurses_in.nurses)
    return NursesPublic(data=nurses, count=len(nurses))
