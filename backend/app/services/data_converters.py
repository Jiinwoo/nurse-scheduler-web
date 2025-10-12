"""데이터 모델 변환 유틸리티"""

from uuid import UUID

from app.models import Nurse as DBNurse
from app.models import PreviousShift as DBPreviousShift
from app.models import ScheduleAssignmentCreate
from app.models import ShiftRequest as DBShiftRequest
from app.models import ShiftType as DBShiftType
from app.services.scheduler_engine import Nurse as SchedulerNurse
from app.services.scheduler_engine import PreviousShift as SchedulerPreviousShift
from app.services.scheduler_engine import RoleType as SchedulerRoleType
from app.services.scheduler_engine import Schedule as SchedulerSchedule
from app.services.scheduler_engine import ShiftRequest as SchedulerShiftRequest
from app.services.scheduler_engine import ShiftType as SchedulerShiftType


def convert_shift_type_to_scheduler(db_shift_type: str) -> SchedulerShiftType:
    """DB ShiftType을 스케줄러 ShiftType으로 변환"""
    mapping = {
        "D": SchedulerShiftType.DAY,
        "E": SchedulerShiftType.EVENING,
        "N": SchedulerShiftType.NIGHT,
        "O": SchedulerShiftType.OFF,
    }
    return mapping.get(db_shift_type, SchedulerShiftType.OFF)


def convert_shift_type_from_scheduler(scheduler_shift_type: SchedulerShiftType) -> str:
    """스케줄러 ShiftType을 DB ShiftType으로 변환"""
    mapping = {
        SchedulerShiftType.DAY: "D",
        SchedulerShiftType.EVENING: "E",
        SchedulerShiftType.NIGHT: "N",
        SchedulerShiftType.OFF: "O",
    }
    return mapping.get(scheduler_shift_type, "O")


def convert_role_type_to_scheduler(db_role: str) -> SchedulerRoleType:
    """DB RoleType을 스케줄러 RoleType으로 변환"""
    mapping = {
        "charge": SchedulerRoleType.CHARGE,
        "acting": SchedulerRoleType.ACTING,
        "training_charge": SchedulerRoleType.TRAINING_CHARGE,
    }
    return mapping.get(db_role, SchedulerRoleType.ACTING)


def db_nurse_to_scheduler(nurse: DBNurse) -> SchedulerNurse:
    """DB Nurse 모델을 스케줄러 Nurse 모델로 변환"""
    return SchedulerNurse(
        name=nurse.name,
        experience=nurse.experience,
        team=nurse.team,
        night_possible=nurse.night_possible,
        role=convert_role_type_to_scheduler(nurse.role.value),
    )


def db_request_to_scheduler_with_nurse(
    request: DBShiftRequest, nurse_name: str
) -> SchedulerShiftRequest:
    """DB ShiftRequest를 스케줄러 ShiftRequest로 변환"""
    return SchedulerShiftRequest(
        nurse_name=nurse_name,
        date=request.request_date,
        shift_type=convert_shift_type_to_scheduler(request.shift_type.value),
    )


def db_previous_to_scheduler_with_nurse(
    previous: DBPreviousShift, nurse_name: str
) -> SchedulerPreviousShift:
    """DB PreviousShift를 스케줄러 PreviousShift로 변환"""
    return SchedulerPreviousShift(
        nurse_name=nurse_name,
        date=previous.shift_date,
        shift_type=convert_shift_type_to_scheduler(previous.shift_type.value),
    )


def scheduler_result_to_db_assignments(
    schedule: SchedulerSchedule, schedule_id: UUID, nurse_name_to_id: dict[str, UUID]
) -> list[ScheduleAssignmentCreate]:
    """스케줄러 결과를 DB ScheduleAssignment 리스트로 변환"""
    assignments = []

    for nurse_name, date_shifts in schedule.assignments.items():
        nurse_id = nurse_name_to_id.get(nurse_name)
        if not nurse_id:
            continue

        for assignment_date, shift_type in date_shifts.items():
            assignment = ScheduleAssignmentCreate(
                schedule_id=schedule_id,
                nurse_id=nurse_id,
                assignment_date=assignment_date,
                shift_type=DBShiftType(convert_shift_type_from_scheduler(shift_type)),
            )
            assignments.append(assignment)

    return assignments


def build_nurse_name_to_id_map(nurses: list[DBNurse]) -> dict[str, UUID]:
    """간호사 이름 -> ID 매핑 생성"""
    return {nurse.name: nurse.id for nurse in nurses}


def build_nurse_id_to_name_map(nurses: list[DBNurse]) -> dict[UUID, str]:
    """간호사 ID -> 이름 매핑 생성"""
    return {nurse.id: nurse.name for nurse in nurses}
