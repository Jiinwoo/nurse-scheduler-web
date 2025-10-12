import csv
import io
from datetime import datetime
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile

from app.api.deps import SessionDep, get_current_active_superuser
from app.models import (
    BulkPreviousShiftCreate,
    Message,
    PreviousShiftCreate,
    PreviousShiftsPublic,
    ShiftType,
    User,
)
from app.nurse_crud import nurse as nurse_crud
from app.nurse_crud import previous_shift as previous_shift_crud

router = APIRouter()


@router.get(
    "/",
    dependencies=[Depends(get_current_active_superuser)],
    response_model=PreviousShiftsPublic,
)
def read_previous_shifts(
    session: SessionDep,
    year: int = Query(..., ge=2020, le=2100),
    month: int = Query(..., ge=1, le=12),
) -> Any:
    """이전 근무 기록 조회"""
    shifts = previous_shift_crud.get_previous_shifts_by_month(session, year, month)
    return PreviousShiftsPublic(data=shifts, count=len(shifts))


@router.post("/import/{schedule_id}", response_model=PreviousShiftsPublic)
def import_from_schedule(
    *,
    session: SessionDep,
    schedule_id: UUID,
    _current_user: User = Depends(get_current_active_superuser),
) -> Any:
    """이전 스케줄에서 근무 기록 가져오기"""
    shifts = previous_shift_crud.import_from_schedule(session, schedule_id)
    if not shifts:
        raise HTTPException(status_code=404, detail="Schedule not found")
    return PreviousShiftsPublic(data=shifts, count=len(shifts))


@router.post("/bulk", response_model=PreviousShiftsPublic)
def bulk_create_previous_shifts(
    *,
    session: SessionDep,
    shifts_in: BulkPreviousShiftCreate,
    _current_user: User = Depends(get_current_active_superuser),
) -> Any:
    """이전 근무 기록 일괄 생성"""
    shifts = previous_shift_crud.bulk_create_previous_shifts(session, shifts_in.shifts)
    return PreviousShiftsPublic(data=shifts, count=len(shifts))


@router.get(
    "/last-days",
    dependencies=[Depends(get_current_active_superuser)],
    response_model=PreviousShiftsPublic,
)
def read_last_days_shifts(
    session: SessionDep,
    year: int = Query(..., ge=2020, le=2100),
    month: int = Query(..., ge=1, le=12),
    days: int = Query(5, ge=1, le=31),
) -> Any:
    """현재 달 기준 이전 달의 마지막 N일 근무 기록 조회"""
    # 이전 달 계산
    if month == 1:
        prev_year = year - 1
        prev_month = 12
    else:
        prev_year = year
        prev_month = month - 1

    shifts = previous_shift_crud.get_last_days_of_month(
        session, prev_year, prev_month, days
    )
    return PreviousShiftsPublic(data=shifts, count=len(shifts))


@router.delete("/month")
def delete_month_previous_shifts(
    *,
    session: SessionDep,
    year: int = Query(..., ge=2020, le=2100),
    month: int = Query(..., ge=1, le=12),
    _current_user: User = Depends(get_current_active_superuser),
) -> Message:
    """특정 월의 모든 이전 근무 기록 삭제"""
    count = previous_shift_crud.delete_by_month(session, year, month)
    return Message(message=f"{count} previous shifts deleted successfully")


@router.post("/upload-csv", response_model=PreviousShiftsPublic)
def upload_previous_shifts_csv(
    *,
    session: SessionDep,
    file: UploadFile = File(...),
    year: int = Query(..., ge=2020, le=2100),
    month: int = Query(..., ge=1, le=12),
    _current_user: User = Depends(get_current_active_superuser),
) -> Any:
    """CSV 파일로 이전 근무 기록 일괄 업로드"""

    # CSV 파일인지 확인
    if not file.filename or not file.filename.endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported")

    try:
        # CSV 파일 읽기
        content = file.file.read()
        csv_reader = csv.DictReader(io.StringIO(content.decode("utf-8")))

        # 필수 칼럼 확인
        required_columns = {"nurse_name", "date", "shift_type"}
        if not required_columns.issubset(set(csv_reader.fieldnames or [])):
            raise HTTPException(
                status_code=400,
                detail=f"CSV must contain columns: {', '.join(required_columns)}",
            )

        shifts_to_create = []
        errors = []

        for row_num, row in enumerate(
            csv_reader, start=2
        ):  # Start from row 2 (after header)
            try:
                # 간호사 이름으로 ID 찾기
                nurse = nurse_crud.get_nurse_by_name(session, row["nurse_name"].strip())
                if not nurse:
                    errors.append(
                        f"Row {row_num}: Nurse '{row['nurse_name']}' not found"
                    )
                    continue

                # 날짜 파싱
                try:
                    shift_date = datetime.strptime(
                        row["date"].strip(), "%Y-%m-%d"
                    ).date()
                except ValueError:
                    errors.append(
                        f"Row {row_num}: Invalid date format '{row['date']}'. Expected YYYY-MM-DD"
                    )
                    continue

                # 근무 타입 검증
                shift_type_str = row["shift_type"].strip().upper()
                try:
                    shift_type = ShiftType(shift_type_str)
                except ValueError:
                    errors.append(
                        f"Row {row_num}: Invalid shift type '{shift_type_str}'. Must be D, E, N, or O"
                    )
                    continue

                # month_year 생성
                month_year = f"{shift_date.year:04d}-{shift_date.month:02d}"

                # PreviousShiftCreate 객체 생성
                shift_create = PreviousShiftCreate(
                    nurse_id=nurse.id,
                    shift_date=shift_date,
                    shift_type=shift_type,
                    month_year=month_year,
                )
                shifts_to_create.append(shift_create)

            except Exception as e:
                errors.append(f"Row {row_num}: {str(e)}")

        # 에러가 있으면 업로드 중단
        if errors:
            raise HTTPException(
                status_code=400,
                detail={
                    "message": "CSV processing failed",
                    "errors": errors[:10],  # 최대 10개 에러만 반환
                },
            )

        if not shifts_to_create:
            raise HTTPException(
                status_code=400, detail="No valid shifts found in CSV file"
            )

        # 해당 월의 기존 데이터 삭제 (선택적)
        previous_shift_crud.delete_by_month(session, year, month)

        # 새 데이터 일괄 생성
        created_shifts = previous_shift_crud.bulk_create_previous_shifts(
            session, shifts_to_create
        )

        return PreviousShiftsPublic(data=created_shifts, count=len(created_shifts))

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=500, detail=f"Failed to process CSV file: {str(e)}"
        )
