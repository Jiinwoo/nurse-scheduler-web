"""스케줄 검증 로직 - 하드/소프트 제약 조건 검증"""

from collections import defaultdict
from datetime import timedelta
from uuid import UUID

from sqlmodel import Session

from app.models import (
    ConstraintViolation,
    RoleType,
    ScheduleValidationResult,
    ShiftType,
)
from app.nurse_crud import nurse as nurse_crud
from app.nurse_crud import previous_shift as previous_shift_crud
from app.nurse_crud import schedule as schedule_crud


def validate_schedule_assignments(
    session: Session, schedule_id: UUID
) -> ScheduleValidationResult:
    """스케줄의 모든 배정을 검증하여 하드/소프트 제약 조건 위반을 반환"""

    # 스케줄과 배정 정보 조회
    schedule = schedule_crud.get_schedule(session, schedule_id)
    if not schedule:
        return ScheduleValidationResult(
            is_valid=False,
            hard_constraints=[
                ConstraintViolation(
                    constraint_type="schedule_not_found",
                    severity="hard",
                    description="스케줄을 찾을 수 없습니다.",
                    affected_items=[str(schedule_id)],
                )
            ],
        )

    assignments = schedule_crud.get_assignments(session, schedule_id)
    if not assignments:
        return ScheduleValidationResult(
            is_valid=False,
            hard_constraints=[
                ConstraintViolation(
                    constraint_type="no_assignments",
                    severity="hard",
                    description="스케줄에 배정이 없습니다.",
                    affected_items=[str(schedule_id)],
                )
            ],
        )

    # 간호사 정보 조회
    nurses_dict = {
        nurse.id: nurse for nurse in nurse_crud.get_nurses(session, is_active=True)
    }

    # 이전 달 근무 기록 조회 (마지막 5일)
    prev_month = schedule.month - 1 if schedule.month > 1 else 12
    prev_year = schedule.year if schedule.month > 1 else schedule.year - 1
    prev_shifts = previous_shift_crud.get_last_days_of_month(
        session, prev_year, prev_month, days=5
    )

    # 배정 데이터를 날짜/간호사별로 정리
    assignments_by_date = defaultdict(list)
    assignments_by_nurse = defaultdict(list)

    for assignment in assignments:
        assignments_by_date[assignment.assignment_date].append(assignment)
        assignments_by_nurse[assignment.nurse_id].append(assignment)

    # 이전 달 근무 기록을 딕셔너리로 변환
    prev_shifts_dict: dict[UUID, dict[date, ShiftType]] = defaultdict(dict)
    for prev_shift in prev_shifts:
        prev_shifts_dict[prev_shift.nurse_id][prev_shift.shift_date] = (
            prev_shift.shift_type
        )

    hard_violations = []
    soft_violations = []

    # === 하드 제약 조건 검증 ===

    # 1. 나이트 근무 불가능한 간호사가 나이트 근무를 하는지 확인
    for nurse_id, nurse_assignments in assignments_by_nurse.items():
        nurse = nurses_dict.get(nurse_id)
        if not nurse or nurse.night_possible:
            continue

        night_assignments = [
            a for a in nurse_assignments if a.shift_type == ShiftType.NIGHT
        ]
        if night_assignments:
            hard_violations.append(
                ConstraintViolation(
                    constraint_type="night_impossible",
                    severity="hard",
                    description=f"{nurse.name} 간호사는 나이트 근무 불가능하지만 나이트 근무가 배정되었습니다.",
                    affected_items=[
                        f"{nurse.name} - {a.assignment_date}" for a in night_assignments
                    ],
                )
            )

    # 2. training_charge가 Evening 근무를 하는지 확인
    for nurse_id, nurse_assignments in assignments_by_nurse.items():
        nurse = nurses_dict.get(nurse_id)
        if not nurse or nurse.role != RoleType.TRAINING_CHARGE:
            continue

        evening_assignments = [
            a for a in nurse_assignments if a.shift_type == ShiftType.EVENING
        ]
        if evening_assignments:
            hard_violations.append(
                ConstraintViolation(
                    constraint_type="training_charge_evening",
                    severity="hard",
                    description=f"{nurse.name} 간호사는 training_charge이므로 Evening 근무가 불가능합니다.",
                    affected_items=[
                        f"{nurse.name} - {a.assignment_date}"
                        for a in evening_assignments
                    ],
                )
            )

    # 3. Evening 근무 다음 날 Day 근무 금지
    for nurse_id, nurse_assignments in assignments_by_nurse.items():
        nurse = nurses_dict.get(nurse_id)
        if not nurse:
            continue

        # 날짜별로 정렬
        sorted_assignments = sorted(nurse_assignments, key=lambda x: x.assignment_date)

        # 이전 달 마지막 날이 Evening이었는지 확인
        first_date = sorted_assignments[0].assignment_date
        prev_date = first_date - timedelta(days=1)
        prev_was_evening = (
            prev_shifts_dict[nurse_id].get(prev_date) == ShiftType.EVENING
        )

        if prev_was_evening and sorted_assignments[0].shift_type == ShiftType.DAY:
            hard_violations.append(
                ConstraintViolation(
                    constraint_type="evening_day_consecutive",
                    severity="hard",
                    description=f"{nurse.name} 간호사는 이전 달 마지막 날 Evening 근무 후 {first_date}에 Day 근무가 배정되었습니다.",
                    affected_items=[f"{nurse.name} - {first_date}"],
                )
            )

        # 월 내부 검사
        for i in range(len(sorted_assignments) - 1):
            current = sorted_assignments[i]
            next_assign = sorted_assignments[i + 1]

            # 연속된 날짜인지 확인
            if (next_assign.assignment_date - current.assignment_date).days == 1:
                if (
                    current.shift_type == ShiftType.EVENING
                    and next_assign.shift_type == ShiftType.DAY
                ):
                    hard_violations.append(
                        ConstraintViolation(
                            constraint_type="evening_day_consecutive",
                            severity="hard",
                            description=f"{nurse.name} 간호사는 Evening 근무 다음 날 Day 근무가 배정되었습니다.",
                            affected_items=[
                                f"{nurse.name} - {current.assignment_date} → {next_assign.assignment_date}"
                            ],
                        )
                    )

    # 4. 나이트 근무 연속성 (2-3일만 허용)
    for nurse_id, nurse_assignments in assignments_by_nurse.items():
        nurse = nurses_dict.get(nurse_id)
        if not nurse or not nurse.night_possible:
            continue

        sorted_assignments = sorted(nurse_assignments, key=lambda x: x.assignment_date)

        # 이전 달 마지막 3일의 나이트 근무 확인
        prev_night_streak = 0
        first_date = sorted_assignments[0].assignment_date
        for i in range(1, 4):
            prev_date = first_date - timedelta(days=i)
            if prev_shifts_dict[nurse_id].get(prev_date) == ShiftType.NIGHT:
                prev_night_streak += 1
            else:
                break

        # 현재 달의 연속 나이트 근무 확인
        current_streak = prev_night_streak
        streak_start = None

        for assignment in sorted_assignments:
            if assignment.shift_type == ShiftType.NIGHT:
                if streak_start is None:
                    streak_start = assignment.assignment_date
                current_streak += 1

                # 4일 이상 연속 나이트는 금지
                if current_streak >= 4:
                    hard_violations.append(
                        ConstraintViolation(
                            constraint_type="night_consecutive_max",
                            severity="hard",
                            description=f"{nurse.name} 간호사는 4일 이상 연속 나이트 근무가 배정되었습니다.",
                            affected_items=[
                                f"{nurse.name} - {streak_start} 부터 {current_streak}일 연속"
                            ],
                        )
                    )
            else:
                # 나이트 스트릭이 1일이면 단독 나이트 (금지)
                if current_streak == 1:
                    hard_violations.append(
                        ConstraintViolation(
                            constraint_type="night_consecutive_min",
                            severity="hard",
                            description=f"{nurse.name} 간호사는 단독 나이트 근무가 배정되었습니다 (최소 2일 연속 필요).",
                            affected_items=[f"{nurse.name} - {streak_start}"],
                        )
                    )

                current_streak = 0
                streak_start = None

        # 마지막 날이 나이트인 경우, 월 마지막에 단독 나이트가 아닌지 확인 (다음 달을 모르므로 경고만)
        if current_streak == 1:
            soft_violations.append(
                ConstraintViolation(
                    constraint_type="night_consecutive_incomplete",
                    severity="soft",
                    description=f"{nurse.name} 간호사는 월 마지막 날에 단독 나이트로 끝납니다. 다음 달에도 나이트 근무가 필요할 수 있습니다.",
                    affected_items=[f"{nurse.name} - {streak_start}"],
                )
            )

    # 5. 나이트 근무 후 2일 휴무
    for nurse_id, nurse_assignments in assignments_by_nurse.items():
        nurse = nurses_dict.get(nurse_id)
        if not nurse or not nurse.night_possible:
            continue

        sorted_assignments = sorted(nurse_assignments, key=lambda x: x.assignment_date)

        # 이전 달 마지막 날이 나이트였는지 확인
        first_date = sorted_assignments[0].assignment_date
        prev_date = first_date - timedelta(days=1)
        prev_prev_date = first_date - timedelta(days=2)

        prev_was_night = prev_shifts_dict[nurse_id].get(prev_date) == ShiftType.NIGHT
        prev_prev_was_night = (
            prev_shifts_dict[nurse_id].get(prev_prev_date) == ShiftType.NIGHT
        )

        # Case 1: 이전 달 마지막 날이 나이트 종료
        if prev_was_night and (
            len(sorted_assignments) == 0
            or sorted_assignments[0].shift_type != ShiftType.NIGHT
        ):
            # 첫 2일은 반드시 휴무여야 함
            if len(sorted_assignments) >= 2:
                if sorted_assignments[0].shift_type != ShiftType.OFF:
                    hard_violations.append(
                        ConstraintViolation(
                            constraint_type="night_rest_required",
                            severity="hard",
                            description=f"{nurse.name} 간호사는 이전 달 나이트 근무 후 첫째 날이 휴무가 아닙니다.",
                            affected_items=[f"{nurse.name} - {first_date}"],
                        )
                    )
                if sorted_assignments[1].shift_type != ShiftType.OFF:
                    hard_violations.append(
                        ConstraintViolation(
                            constraint_type="night_rest_required",
                            severity="hard",
                            description=f"{nurse.name} 간호사는 이전 달 나이트 근무 후 둘째 날이 휴무가 아닙니다.",
                            affected_items=[
                                f"{nurse.name} - {sorted_assignments[1].assignment_date}"
                            ],
                        )
                    )

        # Case 2: 이전 달 마지막 전날 나이트 종료
        elif (
            not prev_was_night
            and prev_prev_was_night
            and prev_shifts_dict[nurse_id].get(prev_date) == ShiftType.OFF
        ):
            # 첫날은 두 번째 휴무일
            if len(sorted_assignments) >= 1:
                if sorted_assignments[0].shift_type != ShiftType.OFF:
                    hard_violations.append(
                        ConstraintViolation(
                            constraint_type="night_rest_required",
                            severity="hard",
                            description=f"{nurse.name} 간호사는 이전 달 나이트 근무 후 두 번째 휴무일이 아닙니다.",
                            affected_items=[f"{nurse.name} - {first_date}"],
                        )
                    )

        # 월 내부 검사
        for i in range(len(sorted_assignments) - 2):
            current = sorted_assignments[i]
            next1 = sorted_assignments[i + 1]
            next2 = sorted_assignments[i + 2]

            # 나이트 블록이 끝나는 지점 확인
            if (
                current.shift_type == ShiftType.NIGHT
                and next1.shift_type != ShiftType.NIGHT
            ):
                # 다음 2일은 반드시 휴무여야 함
                if next1.shift_type != ShiftType.OFF:
                    hard_violations.append(
                        ConstraintViolation(
                            constraint_type="night_rest_required",
                            severity="hard",
                            description=f"{nurse.name} 간호사는 나이트 근무 후 첫째 휴무일이 아닙니다.",
                            affected_items=[f"{nurse.name} - {next1.assignment_date}"],
                        )
                    )

                if next2.shift_type != ShiftType.OFF:
                    hard_violations.append(
                        ConstraintViolation(
                            constraint_type="night_rest_required",
                            severity="hard",
                            description=f"{nurse.name} 간호사는 나이트 근무 후 둘째 휴무일이 아닙니다.",
                            affected_items=[f"{nurse.name} - {next2.assignment_date}"],
                        )
                    )

    # 6. 최대 5일 연속 근무
    for nurse_id, nurse_assignments in assignments_by_nurse.items():
        nurse = nurses_dict.get(nurse_id)
        if not nurse:
            continue

        sorted_assignments = sorted(nurse_assignments, key=lambda x: x.assignment_date)

        # 이전 달 마지막 5일의 근무 확인
        prev_work_streak = 0
        first_date = sorted_assignments[0].assignment_date
        for i in range(1, 6):
            prev_date = first_date - timedelta(days=i)
            if (
                prev_shifts_dict[nurse_id].get(prev_date, ShiftType.OFF)
                != ShiftType.OFF
            ):
                prev_work_streak += 1
            else:
                break

        current_streak = prev_work_streak
        streak_start = None

        for assignment in sorted_assignments:
            if assignment.shift_type != ShiftType.OFF:
                if streak_start is None:
                    streak_start = assignment.assignment_date
                current_streak += 1

                # 6일 이상 연속 근무는 금지
                if current_streak >= 6:
                    hard_violations.append(
                        ConstraintViolation(
                            constraint_type="max_consecutive_work",
                            severity="hard",
                            description=f"{nurse.name} 간호사는 6일 이상 연속 근무가 배정되었습니다.",
                            affected_items=[
                                f"{nurse.name} - {streak_start} 부터 {current_streak}일 연속"
                            ],
                        )
                    )
            else:
                current_streak = 0
                streak_start = None

    # 7. training_charge 동시 근무 금지
    for date_val, date_assignments in assignments_by_date.items():
        # 날짜별 시프트별로 training_charge 수 계산
        for shift_type in [ShiftType.DAY, ShiftType.NIGHT]:
            training_charge_on_shift = [
                a
                for a in date_assignments
                if a.shift_type == shift_type
                and nurses_dict.get(a.nurse_id)
                and nurses_dict[a.nurse_id].role == RoleType.TRAINING_CHARGE
            ]

            if len(training_charge_on_shift) > 1:
                nurse_names = [
                    nurses_dict[a.nurse_id].name for a in training_charge_on_shift
                ]
                hard_violations.append(
                    ConstraintViolation(
                        constraint_type="training_charge_simultaneous",
                        severity="hard",
                        description=f"{date_val} {shift_type.value} 근무에 training_charge 간호사가 2명 이상 배정되었습니다.",
                        affected_items=[f"{date_val} - {', '.join(nurse_names)}"],
                    )
                )

    # === 소프트 제약 조건 검증 ===

    # 1. 휴무일 수 검증
    for nurse_id, nurse_assignments in assignments_by_nurse.items():
        nurse = nurses_dict.get(nurse_id)
        if not nurse:
            continue

        off_days = [a for a in nurse_assignments if a.shift_type == ShiftType.OFF]
        off_count = len(off_days)

        if off_count < schedule.holidays:
            soft_violations.append(
                ConstraintViolation(
                    constraint_type="insufficient_holidays",
                    severity="soft",
                    description=f"{nurse.name} 간호사는 최소 휴무일({schedule.holidays}일)보다 적은 {off_count}일의 휴무가 배정되었습니다.",
                    affected_items=[f"{nurse.name} - {off_count}일"],
                )
            )
        elif off_count > schedule.holidays + schedule.holidays_over:
            soft_violations.append(
                ConstraintViolation(
                    constraint_type="excess_holidays",
                    severity="soft",
                    description=f"{nurse.name} 간호사는 최대 휴무일({schedule.holidays + schedule.holidays_over}일)보다 많은 {off_count}일의 휴무가 배정되었습니다.",
                    affected_items=[f"{nurse.name} - {off_count}일"],
                )
            )

    # 2. Day/Evening 근무 시 시니어 간호사 포함 검증
    for date_val, date_assignments in assignments_by_date.items():
        for shift_type in [ShiftType.DAY, ShiftType.EVENING]:
            senior_on_shift = [
                a
                for a in date_assignments
                if a.shift_type == shift_type
                and nurses_dict.get(a.nurse_id)
                and nurses_dict[a.nurse_id].experience >= 5
            ]

            if len(senior_on_shift) < 1:
                soft_violations.append(
                    ConstraintViolation(
                        constraint_type="senior_required",
                        severity="soft",
                        description=f"{date_val} {shift_type.value} 근무에 시니어 간호사(5년 이상)가 없습니다.",
                        affected_items=[f"{date_val} - {shift_type.value}"],
                    )
                )

    # 3. Night 근무 경력 구성 검증 (시니어/중간/주니어 각 1명)
    for date_val, date_assignments in assignments_by_date.items():
        night_assignments = [
            a for a in date_assignments if a.shift_type == ShiftType.NIGHT
        ]

        senior_count = sum(
            1
            for a in night_assignments
            if nurses_dict.get(a.nurse_id) and nurses_dict[a.nurse_id].experience >= 5
        )
        mid_count = sum(
            1
            for a in night_assignments
            if nurses_dict.get(a.nurse_id)
            and 3 <= nurses_dict[a.nurse_id].experience <= 4
        )
        junior_count = sum(
            1
            for a in night_assignments
            if nurses_dict.get(a.nurse_id) and nurses_dict[a.nurse_id].experience <= 2
        )

        if senior_count != 1 or mid_count != 1 or junior_count != 1:
            soft_violations.append(
                ConstraintViolation(
                    constraint_type="night_experience_composition",
                    severity="soft",
                    description=f"{date_val} 나이트 근무의 경력 구성이 적절하지 않습니다 (시니어:{senior_count}, 중간:{mid_count}, 주니어:{junior_count}).",
                    affected_items=[
                        f"{date_val} - 시니어:{senior_count}/중간:{mid_count}/주니어:{junior_count}"
                    ],
                )
            )

    # 4. Day/Evening 역할 구성 검증
    for date_val, date_assignments in assignments_by_date.items():
        for shift_type in [ShiftType.DAY, ShiftType.EVENING]:
            shift_assignments = [
                a for a in date_assignments if a.shift_type == shift_type
            ]

            if shift_type == ShiftType.DAY:
                # Day: charge + training_charge 3명
                charge_count = sum(
                    1
                    for a in shift_assignments
                    if nurses_dict.get(a.nurse_id)
                    and nurses_dict[a.nurse_id].role
                    in [RoleType.CHARGE, RoleType.TRAINING_CHARGE]
                )
                acting_count = sum(
                    1
                    for a in shift_assignments
                    if nurses_dict.get(a.nurse_id)
                    and nurses_dict[a.nurse_id].role == RoleType.ACTING
                )

                if charge_count != 3:
                    soft_violations.append(
                        ConstraintViolation(
                            constraint_type="day_charge_count",
                            severity="soft",
                            description=f"{date_val} Day 근무에 charge/training_charge 간호사가 {charge_count}명입니다 (권장: 3명).",
                            affected_items=[f"{date_val} - Day - {charge_count}명"],
                        )
                    )

                if acting_count < 2 or acting_count > 3:
                    soft_violations.append(
                        ConstraintViolation(
                            constraint_type="day_acting_count",
                            severity="soft",
                            description=f"{date_val} Day 근무에 acting 간호사가 {acting_count}명입니다 (권장: 2-3명).",
                            affected_items=[f"{date_val} - Day - {acting_count}명"],
                        )
                    )

            elif shift_type == ShiftType.EVENING:
                # Evening: charge만 3명
                charge_count = sum(
                    1
                    for a in shift_assignments
                    if nurses_dict.get(a.nurse_id)
                    and nurses_dict[a.nurse_id].role == RoleType.CHARGE
                )
                acting_count = sum(
                    1
                    for a in shift_assignments
                    if nurses_dict.get(a.nurse_id)
                    and nurses_dict[a.nurse_id].role == RoleType.ACTING
                )

                if charge_count != 3:
                    soft_violations.append(
                        ConstraintViolation(
                            constraint_type="evening_charge_count",
                            severity="soft",
                            description=f"{date_val} Evening 근무에 charge 간호사가 {charge_count}명입니다 (권장: 3명).",
                            affected_items=[f"{date_val} - Evening - {charge_count}명"],
                        )
                    )

                if acting_count < 2 or acting_count > 3:
                    soft_violations.append(
                        ConstraintViolation(
                            constraint_type="evening_acting_count",
                            severity="soft",
                            description=f"{date_val} Evening 근무에 acting 간호사가 {acting_count}명입니다 (권장: 2-3명).",
                            affected_items=[f"{date_val} - Evening - {acting_count}명"],
                        )
                    )

    # 결과 반환
    is_valid = len(hard_violations) == 0

    return ScheduleValidationResult(
        is_valid=is_valid,
        hard_constraints=hard_violations,
        soft_constraints=soft_violations,
        score=None,  # 점수 계산은 복잡하므로 생략
    )
