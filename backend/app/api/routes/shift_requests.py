import csv
import io
from datetime import datetime
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile

from app.api.deps import SessionDep, get_current_active_superuser
from app.models import (
    BulkShiftRequestCreate,
    Message,
    ShiftRequestCreate,
    ShiftRequestPublic,
    ShiftRequestsPublic,
    ShiftType,
    User,
)
from app.nurse_crud import nurse as nurse_crud
from app.nurse_crud import shift_request as shift_request_crud

router = APIRouter()


@router.post("/", response_model=ShiftRequestPublic)
def create_shift_request(
    *,
    session: SessionDep,
    request_in: ShiftRequestCreate,
    _current_user: User = Depends(get_current_active_superuser),
) -> Any:
    """희망 근무 요청 생성"""
    request = shift_request_crud.create_shift_request(session, request_in)
    return request


@router.get(
    "/",
    dependencies=[Depends(get_current_active_superuser)],
    response_model=ShiftRequestsPublic,
)
def read_shift_requests(
    session: SessionDep,
    year: int = Query(..., ge=2020, le=2100),
    month: int = Query(..., ge=1, le=12),
    nurse_id: UUID | None = None,
) -> Any:
    """월별 희망 근무 요청 목록 조회"""
    requests = shift_request_crud.get_requests_by_month(session, year, month, nurse_id)
    return ShiftRequestsPublic(data=requests, count=len(requests))


@router.delete("/{request_id}")
def delete_shift_request(
    *,
    session: SessionDep,
    request_id: UUID,
    _current_user: User = Depends(get_current_active_superuser),
) -> Message:
    """희망 근무 요청 삭제"""
    success = shift_request_crud.delete_shift_request(session, request_id)
    if not success:
        raise HTTPException(status_code=404, detail="Shift request not found")
    return Message(message="Shift request deleted successfully")


@router.post("/bulk", response_model=ShiftRequestsPublic)
def bulk_create_shift_requests(
    *,
    session: SessionDep,
    requests_in: BulkShiftRequestCreate,
    _current_user: User = Depends(get_current_active_superuser),
) -> Any:
    """희망 근무 요청 일괄 생성"""
    requests = shift_request_crud.bulk_create_requests(session, requests_in.requests)
    return ShiftRequestsPublic(data=requests, count=len(requests))


@router.delete("/month/batch")
def delete_month_shift_requests(
    *,
    session: SessionDep,
    year: int = Query(..., ge=2020, le=2100),
    month: int = Query(..., ge=1, le=12),
    nurse_id: UUID | None = None,
    _current_user: User = Depends(get_current_active_superuser),
) -> Message:
    """월 단위로 희망 근무 요청 삭제"""
    count = shift_request_crud.delete_requests_by_month(session, year, month, nurse_id)
    return Message(message=f"{count} shift requests deleted successfully")


@router.post("/upload-csv", response_model=ShiftRequestsPublic)
def upload_shift_requests_csv(
    *,
    session: SessionDep,
    file: UploadFile = File(...),
    year: int = Query(..., ge=2020, le=2100),
    month: int = Query(..., ge=1, le=12),
    _current_user: User = Depends(get_current_active_superuser),
) -> Any:
    """CSV 파일로 희망 근무 요청 일괄 업로드"""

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

        requests_to_create = []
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
                    request_date = datetime.strptime(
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

                # 해당 월의 요청인지 확인 (선택적 검증)
                if request_date.year != year or request_date.month != month:
                    errors.append(
                        f"Row {row_num}: Date '{row['date']}' is not in {year}-{month:02d}"
                    )
                    continue

                # ShiftRequestCreate 객체 생성
                request_create = ShiftRequestCreate(
                    nurse_id=nurse.id, request_date=request_date, shift_type=shift_type
                )
                requests_to_create.append(request_create)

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

        if not requests_to_create:
            raise HTTPException(
                status_code=400, detail="No valid requests found in CSV file"
            )

        # 해당 월의 기존 데이터 삭제 (선택적)
        shift_request_crud.delete_requests_by_month(session, year, month)

        # 새 데이터 일괄 생성
        created_requests = shift_request_crud.bulk_create_requests(
            session, requests_to_create
        )

        return ShiftRequestsPublic(data=created_requests, count=len(created_requests))

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=500, detail=f"Failed to process CSV file: {str(e)}"
        )
