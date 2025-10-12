"""핵심 스케줄링 엔진 (백엔드 전용)"""

from collections import defaultdict
from datetime import date, timedelta

from ortools.sat.python import cp_model

from app.models import RoleType, ShiftType


class Schedule:
    """스케줄 결과 클래스"""

    def __init__(self, assignments: dict[str, dict[date, ShiftType]]):
        self.assignments = assignments


class Nurse:
    """스케줄러용 간호사 모델"""

    def __init__(
        self,
        name: str,
        experience: int,
        team: str,
        night_possible: bool,
        role: RoleType,
    ):
        self.name = name
        self.experience = experience
        self.team = team
        self.night_possible = night_possible
        self.role = role

    @property
    def is_senior(self) -> bool:
        return self.experience >= 5

    @property
    def is_mid_level(self) -> bool:
        return 3 <= self.experience <= 4

    @property
    def is_junior(self) -> bool:
        return self.experience <= 2


class ShiftRequest:
    """희망 근무 요청"""

    def __init__(self, nurse_name: str, date: date, shift_type: ShiftType):
        self.nurse_name = nurse_name
        self.date = date
        self.shift_type = shift_type

    def __str__(self):
        return f"ShiftRequest(nurse_name='{self.nurse_name}', date=datetime.date({self.date.year}, {self.date.month}, {self.date.day}), shift_type={self.shift_type!r})"


class PreviousShift:
    """이전 달 근무 기록"""

    def __init__(self, nurse_name: str, date: date, shift_type: ShiftType):
        self.nurse_name = nurse_name
        self.date = date
        self.shift_type = shift_type

    def __str__(self):
        return f"PreviousShift(nurse_name='{self.nurse_name}', date=datetime.date({self.date.year}, {self.date.month}, {self.date.day}), shift_type={self.shift_type!r})"


class MultipleSolutionsCallback(cp_model.CpSolverSolutionCallback):
    """여러 해를 찾기 위한 콜백"""

    def __init__(
        self,
        variables: dict,
        nurses: list[Nurse],
        dates: list[date],
        solution_limit: int,
    ):
        cp_model.CpSolverSolutionCallback.__init__(self)
        self._variables = variables
        self._nurses = nurses
        self._dates = dates
        self._solution_limit = solution_limit
        self._solution_count = 0
        self._solutions = []

    def on_solution_callback(self):
        """해를 찾을 때마다 호출되는 콜백"""
        self._solution_count += 1

        # 현재 해를 저장
        current_solution = {}
        for nurse in self._nurses:
            current_solution[nurse.name] = {}
            for d in self._dates:
                shift_var = self._variables[(nurse.name, d)]
                shift_value = self.Value(shift_var)
                current_solution[nurse.name][d] = self._int_to_shift_type(shift_value)

        schedule = Schedule(assignments=current_solution)
        self._solutions.append(schedule)

        if self._solution_count >= self._solution_limit:
            self.StopSearch()

    def _int_to_shift_type(self, value: int) -> ShiftType:
        """정수를 ShiftType으로 변환"""
        mapping = {
            0: ShiftType.DAY,
            1: ShiftType.EVENING,
            2: ShiftType.NIGHT,
            3: ShiftType.OFF,
        }
        return mapping[value]

    @property
    def solutions(self) -> list[Schedule]:
        return self._solutions


class NurseScheduler:
    """간호사 근무 배정 스케줄러"""

    def __init__(self):
        self.model = cp_model.CpModel()

    def create_schedule(
        self,
        nurses: list[Nurse],
        year: int,
        month: int,
        holidays: int,
        holidays_over: int,
        previous_shifts: list[PreviousShift],
        shift_requests: list[ShiftRequest],
        num_solutions: int = 1,
        reduced_acting_dates: list[int] | None = None,
    ) -> list[Schedule]:
        """근무표 생성"""
        # 해당 월의 모든 날짜 생성
        dates = self._get_month_dates(year, month)

        # 변수 정의
        shifts = {}
        for nurse in nurses:
            for d in dates:
                shifts[(nurse.name, d)] = self.model.NewIntVar(
                    0, 3, f"shift_{nurse.name}_{d}"
                )

        # 제약 조건 추가
        self._add_constraints(
            nurses,
            dates,
            holidays,
            holidays_over,
            previous_shifts,
            shifts,
            reduced_acting_dates,
        )

        # 최적화 목표 설정
        objective = self._create_objective(
            nurses, dates, shift_requests, shifts, holidays
        )
        self.model.Maximize(objective)

        # 솔버 실행
        solver = cp_model.CpSolver()

        if num_solutions == 1:
            # 단일 해 찾기
            status = solver.Solve(self.model)
            if status == cp_model.OPTIMAL or status == cp_model.FEASIBLE:
                schedule = self._extract_schedule(nurses, dates, shifts, solver)
                return [schedule]
            else:
                return []
        else:
            # 여러 해 찾기
            solution_callback = MultipleSolutionsCallback(
                shifts, nurses, dates, num_solutions
            )
            solver.parameters.enumerate_all_solutions = True
            status = solver.Solve(self.model, solution_callback)
            return solution_callback.solutions

    def _get_month_dates(self, year: int, month: int) -> list[date]:
        """해당 월의 모든 날짜 반환"""
        dates = []
        current_date = date(year, month, 1)

        while current_date.month == month:
            dates.append(current_date)
            current_date += timedelta(days=1)

        return dates

    def _add_constraints(
        self,
        nurses: list[Nurse],
        dates: list[date],
        holidays: int,
        holidays_over: int,
        previous_shifts: list[PreviousShift],
        shifts: dict,
        reduced_acting_dates: list[int] | None = None,
    ):
        """제약 조건 추가"""

        # 1. 휴무일 수 제약 (최소/최대)
        for nurse in nurses:
            off_count = 0
            for d in dates:
                is_off = self.model.NewBoolVar(f"off_{nurse.name}_{d}")
                self.model.Add(shifts[(nurse.name, d)] == 3).OnlyEnforceIf(is_off)
                self.model.Add(shifts[(nurse.name, d)] != 3).OnlyEnforceIf(is_off.Not())
                off_count += is_off

            # 최소 휴무일 보장
            self.model.Add(off_count >= holidays)
            # 최대 휴무일 제한 (보장 휴무일 + 허용 추가 휴무일)
            self.model.Add(off_count <= holidays + holidays_over)

        # 2. 근무별 경력 구성 규칙
        for d in dates:
            # Day 근무 시 시니어 간호사 포함 (정확히 1명)
            senior_day_count = 0
            for nurse in nurses:
                if nurse.is_senior:
                    is_senior_day = self.model.NewBoolVar(
                        f"senior_day_{nurse.name}_{d}"
                    )
                    self.model.Add(shifts[(nurse.name, d)] == 0).OnlyEnforceIf(
                        is_senior_day
                    )
                    self.model.Add(shifts[(nurse.name, d)] != 0).OnlyEnforceIf(
                        is_senior_day.Not()
                    )
                    senior_day_count += is_senior_day
            self.model.Add(senior_day_count == 1)

            # Evening 근무 시 시니어 간호사 포함 (정확히 1명)
            senior_evening_count = 0
            for nurse in nurses:
                if nurse.is_senior:
                    is_senior_evening = self.model.NewBoolVar(
                        f"senior_evening_{nurse.name}_{d}"
                    )
                    self.model.Add(shifts[(nurse.name, d)] == 1).OnlyEnforceIf(
                        is_senior_evening
                    )
                    self.model.Add(shifts[(nurse.name, d)] != 1).OnlyEnforceIf(
                        is_senior_evening.Not()
                    )
                    senior_evening_count += is_senior_evening
            self.model.Add(senior_evening_count == 1)

            # Night 근무 경력별 구성 (시니어 1, 중간 1, 주니어 1)
            senior_nurses_on_night = []
            mid_level_nurses_on_night = []
            junior_nurses_on_night = []

            for nurse in nurses:
                if not nurse.night_possible:
                    continue

                is_on_night = self.model.NewBoolVar(f"is_on_night_{nurse.name}_{d}")
                self.model.Add(shifts[(nurse.name, d)] == 2).OnlyEnforceIf(is_on_night)
                self.model.Add(shifts[(nurse.name, d)] != 2).OnlyEnforceIf(
                    is_on_night.Not()
                )

                if nurse.is_senior:
                    senior_nurses_on_night.append(is_on_night)
                elif nurse.is_mid_level:
                    mid_level_nurses_on_night.append(is_on_night)
                elif nurse.is_junior:
                    junior_nurses_on_night.append(is_on_night)

            self.model.Add(sum(senior_nurses_on_night) == 1)
            self.model.Add(sum(mid_level_nurses_on_night) == 1)
            self.model.Add(sum(junior_nurses_on_night) == 1)

        # 3. 역할 기반 제약 (Day/Evening 근무)
        for d in dates:
            # Day 근무: charge + training_charge 3명, acting 2~3명
            charge_day_count = 0
            acting_day_count = 0

            for nurse in nurses:
                if (
                    nurse.role == RoleType.CHARGE
                    or nurse.role == RoleType.TRAINING_CHARGE
                ):
                    is_charge_day = self.model.NewBoolVar(
                        f"charge_day_{nurse.name}_{d}"
                    )
                    self.model.Add(shifts[(nurse.name, d)] == 0).OnlyEnforceIf(
                        is_charge_day
                    )
                    self.model.Add(shifts[(nurse.name, d)] != 0).OnlyEnforceIf(
                        is_charge_day.Not()
                    )
                    charge_day_count += is_charge_day

                elif nurse.role == RoleType.ACTING:
                    is_acting_day = self.model.NewBoolVar(
                        f"acting_day_{nurse.name}_{d}"
                    )
                    self.model.Add(shifts[(nurse.name, d)] == 0).OnlyEnforceIf(
                        is_acting_day
                    )
                    self.model.Add(shifts[(nurse.name, d)] != 0).OnlyEnforceIf(
                        is_acting_day.Not()
                    )
                    acting_day_count += is_acting_day

            # Day 근무: charge + training_charge 정확히 3명
            self.model.Add(charge_day_count == 3)
            # Day 근무: acting 최소 인원 설정 (연휴 기간에는 1명, 일반적으로는 2명)
            if reduced_acting_dates and d.day in reduced_acting_dates:
                self.model.Add(acting_day_count == 1)
            else:
                self.model.Add(acting_day_count >= 2)
                self.model.Add(acting_day_count <= 3)

            # Evening 근무: charge만 3명, acting 2~3명 (training_charge 제외)
            charge_evening_count = 0
            acting_evening_count = 0

            for nurse in nurses:
                if nurse.role == RoleType.CHARGE:
                    is_charge_evening = self.model.NewBoolVar(
                        f"charge_evening_{nurse.name}_{d}"
                    )
                    self.model.Add(shifts[(nurse.name, d)] == 1).OnlyEnforceIf(
                        is_charge_evening
                    )
                    self.model.Add(shifts[(nurse.name, d)] != 1).OnlyEnforceIf(
                        is_charge_evening.Not()
                    )
                    charge_evening_count += is_charge_evening

                elif nurse.role == RoleType.ACTING:
                    is_acting_evening = self.model.NewBoolVar(
                        f"acting_evening_{nurse.name}_{d}"
                    )
                    self.model.Add(shifts[(nurse.name, d)] == 1).OnlyEnforceIf(
                        is_acting_evening
                    )
                    self.model.Add(shifts[(nurse.name, d)] != 1).OnlyEnforceIf(
                        is_acting_evening.Not()
                    )
                    acting_evening_count += is_acting_evening

            # Evening 근무: charge 정확히 3명
            self.model.Add(charge_evening_count == 3)
            # Evening 근무: acting 최소 인원 설정 (연휴 기간에는 1명, 일반적으로는 2명)
            if reduced_acting_dates and d.day in reduced_acting_dates:
                self.model.Add(acting_evening_count == 1)
            else:
                self.model.Add(acting_evening_count >= 2)
                self.model.Add(acting_evening_count <= 3)

        # 4. 나이트 근무 연속성 (2일 또는 3일) - 월 경계 처리 포함
        self._add_night_consecutive_constraints(nurses, dates, shifts, previous_shifts)

        # 5. 나이트 근무 후 2일 휴무 - 월 경계 처리 포함
        self._add_night_rest_constraints(nurses, dates, shifts, previous_shifts)

        # 6. 최대 5일 연속 근무 - 월 경계 처리 포함
        self._add_max_consecutive_work_constraints(
            nurses, dates, previous_shifts, shifts
        )

        # 7. 나이트 근무 불가능한 간호사는 나이트 근무 금지
        for nurse in nurses:
            if not nurse.night_possible:
                for d in dates:
                    self.model.Add(shifts[(nurse.name, d)] != 2)  # NIGHT = 2

        # 8. Evening 근무 후 다음 날 Day 근무 금지
        self._add_evening_day_constraint(nurses, dates, previous_shifts, shifts)

        # 9. training_charge 특수 제약 조건
        self._add_training_charge_constraints(nurses, dates, shifts)

    def _add_night_consecutive_constraints(
        self,
        nurses: list[Nurse],
        dates: list[date],
        shifts: dict,
        previous_shifts: list[PreviousShift],
    ):
        """나이트 근무 연속성 제약 (2일 또는 3일) - 월 경계 처리 포함"""

        # 이전 달 근무 기록을 딕셔너리로 변환
        prev_shifts_dict = defaultdict(dict)
        for prev_shift in previous_shifts:
            prev_shifts_dict[prev_shift.nurse_name][prev_shift.date] = (
                prev_shift.shift_type
            )

        for nurse in nurses:
            if not nurse.night_possible:
                continue

            # 각 날짜에 대한 나이트 근무 여부 불리언 변수 생성
            is_night_vars = {}
            for d in dates:
                var = self.model.NewBoolVar(f"is_night_{nurse.name}_{d.day}")
                self.model.Add(shifts[(nurse.name, d)] == 2).OnlyEnforceIf(var)
                self.model.Add(shifts[(nurse.name, d)] != 2).OnlyEnforceIf(var.Not())
                is_night_vars[d] = var

            # 월 경계 처리: 이전 달 마지막 날이 단독 나이트였을 경우, 현재 달 첫 날은 반드시 나이트여야 함
            first_day_of_month = dates[0]
            prev_date = first_day_of_month - timedelta(days=1)
            prev_prev_date = first_day_of_month - timedelta(days=2)

            prev_was_night = (
                prev_shifts_dict[nurse.name].get(prev_date) == ShiftType.NIGHT
            )
            prev_prev_was_night = (
                prev_shifts_dict[nurse.name].get(prev_prev_date) == ShiftType.NIGHT
            )

            if prev_was_night and not prev_prev_was_night:
                # 이전 달 마지막 날이 단독 나이트 시작이므로, 현재 달 첫 날은 반드시 나이트
                self.model.Add(is_night_vars[first_day_of_month] == 1)

            # 제약 1: 단독 나이트 근무 금지 (최소 2일 연속)
            for i, d in enumerate(dates):
                current_night = is_night_vars[d]

                # 이전 날의 나이트 근무 여부 확인
                if i > 0:
                    prev_night = is_night_vars[dates[i - 1]]
                else:
                    # 월의 첫 날: 이전 달 마지막 날 확인
                    prev_date = d - timedelta(days=1)
                    prev_was_night = (
                        prev_shifts_dict[nurse.name].get(prev_date) == ShiftType.NIGHT
                    )
                    if prev_was_night:
                        prev_night = self.model.NewBoolVar(
                            f"prev_month_night_{nurse.name}"
                        )
                        self.model.Add(prev_night == 1)
                    else:
                        prev_night = self.model.NewBoolVar(
                            f"prev_month_not_night_{nurse.name}"
                        )
                        self.model.Add(prev_night == 0)

                # 다음 날의 나이트 근무 여부 확인
                if i < len(dates) - 1:
                    next_night = is_night_vars[dates[i + 1]]
                else:
                    # 월의 마지막 날: 다음 달은 고려하지 않음 (False로 설정)
                    next_night = self.model.NewBoolVar(
                        f"next_month_not_night_{nurse.name}"
                    )
                    self.model.Add(next_night == 0)

                # 단독 나이트 근무 금지: 현재가 나이트면 이전 또는 다음도 나이트여야 함
                # not(current) OR prev OR next
                self.model.AddBoolOr([current_night.Not(), prev_night, next_night])

            # 제약 2: 4일 이상 연속 나이트 근무 금지
            # 이전 달 마지막 3일 + 현재 달 전체를 고려
            extended_nights = []

            # 이전 달 마지막 3일 추가
            for i in range(3, 0, -1):
                prev_date = dates[0] - timedelta(days=i)
                was_night = (
                    prev_shifts_dict[nurse.name].get(prev_date) == ShiftType.NIGHT
                )
                if was_night:
                    night_var = self.model.NewBoolVar(f"prev_night_{nurse.name}_{i}")
                    self.model.Add(night_var == 1)
                else:
                    night_var = self.model.NewBoolVar(
                        f"prev_not_night_{nurse.name}_{i}"
                    )
                    self.model.Add(night_var == 0)
                extended_nights.append(night_var)

            # 현재 달 추가
            for d in dates:
                extended_nights.append(is_night_vars[d])

            # 4일 슬라이딩 윈도우에서 최대 3일까지만 나이트 근무 허용
            for i in range(len(extended_nights) - 3):
                window_nights = extended_nights[i : i + 4]
                self.model.Add(sum(window_nights) <= 3)

    def _add_night_rest_constraints(
        self,
        nurses: list[Nurse],
        dates: list[date],
        shifts: dict,
        previous_shifts: list[PreviousShift],
    ):
        """나이트 근무 후 2일 휴무 제약 (월 경계 처리 포함)"""
        prev_shifts_dict = defaultdict(dict)
        for prev_shift in previous_shifts:
            prev_shifts_dict[prev_shift.nurse_name][prev_shift.date] = (
                prev_shift.shift_type
            )

        for nurse in nurses:
            if not nurse.night_possible:
                continue

            # 각 날짜의 나이트 근무 여부 변수
            is_night = {}
            for d in dates:
                var = self.model.NewBoolVar(f"is_night_{nurse.name}_{d}")
                self.model.Add(shifts[(nurse.name, d)] == 2).OnlyEnforceIf(var)
                self.model.Add(shifts[(nurse.name, d)] != 2).OnlyEnforceIf(var.Not())
                is_night[d] = var

            # 월 경계 처리 강화
            if len(dates) >= 2:
                first_day = dates[0]
                second_day = dates[1]
                day_minus_1 = first_day - timedelta(days=1)
                day_minus_2 = first_day - timedelta(days=2)

                shift_on_day_minus_1 = prev_shifts_dict[nurse.name].get(day_minus_1)
                shift_on_day_minus_2 = prev_shifts_dict[nurse.name].get(day_minus_2)

                # Case 1: 이전 달 마지막 날에 나이트 근무가 종료되는 경우
                # (예: 6/30 N, 7/1 not N -> 7/1, 7/2는 OFF)
                if shift_on_day_minus_1 == ShiftType.NIGHT:
                    # 7/1이 나이트가 아니라면, 7/1과 7/2는 반드시 휴무여야 함
                    self.model.Add(shifts[(nurse.name, first_day)] == 3).OnlyEnforceIf(
                        is_night[first_day].Not()
                    )
                    self.model.Add(shifts[(nurse.name, second_day)] == 3).OnlyEnforceIf(
                        is_night[first_day].Not()
                    )

                # Case 2: 이전 달 마지막 전날에 나이트 근무가 종료되는 경우
                # (예: 6/29 N, 6/30 not N -> 6/30, 7/1은 OFF)
                # 이 경우 7/1은 두 번째 휴무일이므로 반드시 OFF여야 함
                elif (
                    shift_on_day_minus_2 == ShiftType.NIGHT
                    and shift_on_day_minus_1 != ShiftType.NIGHT
                ):
                    self.model.Add(shifts[(nurse.name, first_day)] == 3)

            # 월 내부 처리: d-1이 나이트이고 d가 나이트가 아닐 때, d와 d+1은 휴무여야 함
            for i in range(1, len(dates) - 1):
                prev_is_night = is_night[dates[i - 1]]
                current_is_not_night = is_night[dates[i]].Not()

                # 나이트 블록 종료 지점 변수
                end_of_block = self.model.NewBoolVar(f"end_of_block_{nurse.name}_{i}")
                self.model.AddBoolAnd(
                    [prev_is_night, current_is_not_night]
                ).OnlyEnforceIf(end_of_block)
                self.model.AddBoolOr(
                    [prev_is_night.Not(), is_night[dates[i]]]
                ).OnlyEnforceIf(end_of_block.Not())

                # 나이트 블록이 끝나면 현재 날과 다음 날은 반드시 휴무
                self.model.Add(shifts[(nurse.name, dates[i])] == 3).OnlyEnforceIf(
                    end_of_block
                )
                self.model.Add(shifts[(nurse.name, dates[i + 1])] == 3).OnlyEnforceIf(
                    end_of_block
                )

    def _add_max_consecutive_work_constraints(
        self,
        nurses: list[Nurse],
        dates: list[date],
        previous_shifts: list[PreviousShift],
        shifts: dict,
    ):
        """최대 5일 연속 근무 제한 (월 경계 처리 포함)"""

        # 이전 달 근무 기록을 딕셔너리로 변환
        prev_shifts_dict = defaultdict(dict)
        for prev_shift in previous_shifts:
            prev_shifts_dict[prev_shift.nurse_name][prev_shift.date] = (
                prev_shift.shift_type
            )

        for nurse in nurses:
            # 각 날짜에 대한 근무 여부 불리언 변수 생성 (OFF가 아니면 근무)
            is_working_vars = {}
            for d in dates:
                var = self.model.NewBoolVar(f"is_working_{nurse.name}_{d.day}")
                self.model.Add(shifts[(nurse.name, d)] != 3).OnlyEnforceIf(var)
                self.model.Add(shifts[(nurse.name, d)] == 3).OnlyEnforceIf(var.Not())
                is_working_vars[d] = var

            # 월 경계 처리: 이전 5일 연속 근무 시, 첫날은 반드시 휴무
            first_day_of_month = dates[0]
            consecutive_work_days_before = 0

            for i in range(1, 6):
                day = first_day_of_month - timedelta(days=i)
                if (
                    prev_shifts_dict[nurse.name].get(day, ShiftType.OFF)
                    != ShiftType.OFF
                ):
                    consecutive_work_days_before += 1
                else:
                    break  # 연속이 끊기면 중단

            if consecutive_work_days_before >= 5:
                # 이전 5일 연속 근무했으므로 첫날은 반드시 휴무
                self.model.Add(is_working_vars[first_day_of_month] == 0)

            # 6일 연속 근무 금지 - 이전 달 5일 + 현재 달 전체 고려
            extended_work_days = []

            # 이전 달 마지막 5일 추가
            for i in range(5, 0, -1):
                prev_date = dates[0] - timedelta(days=i)
                was_work = (
                    prev_shifts_dict[nurse.name].get(prev_date, ShiftType.OFF)
                    != ShiftType.OFF
                )

                work_var = self.model.NewBoolVar(f"prev_work_{nurse.name}_{i}")
                self.model.Add(work_var == (1 if was_work else 0))
                extended_work_days.append(work_var)

            # 현재 달 추가
            for d in dates:
                extended_work_days.append(is_working_vars[d])

            # 6일 길이의 슬라이딩 윈도우를 사용하여 6일 연속 근무를 금지
            for i in range(len(extended_work_days) - 5):
                window_work_days = extended_work_days[i : i + 6]
                self.model.Add(sum(window_work_days) <= 5)

    def _create_objective(
        self,
        nurses: list[Nurse],
        dates: list[date],
        shift_requests: list[ShiftRequest],
        shifts: dict,
        holidays: int,
    ) -> cp_model.LinearExpr:
        """최적화 목표 생성"""
        objective_terms = []

        # 희망 근무 반영 (가중치 10)
        request_dict = {}
        for request in shift_requests:
            key = (request.nurse_name, request.date)
            request_dict[key] = request.shift_type

        for nurse in nurses:
            for d in dates:
                key = (nurse.name, d)
                if key in request_dict:
                    requested_shift = request_dict[key]
                    shift_value = self._shift_type_to_int(requested_shift)

                    # 희망 근무와 일치하면 보상
                    is_match = self.model.NewBoolVar(f"request_match_{nurse.name}_{d}")
                    self.model.Add(
                        shifts[(nurse.name, d)] == shift_value
                    ).OnlyEnforceIf(is_match)
                    self.model.Add(
                        shifts[(nurse.name, d)] != shift_value
                    ).OnlyEnforceIf(is_match.Not())

                    objective_terms.append(is_match * 60)

        # 나이트 근무 그룹별 균등 분배 (가중치 -5)
        # 1단계: 간호사 그룹 분리 (시니어/미드/주니어)
        senior_night_nurses = [n for n in nurses if n.is_senior and n.night_possible]
        mid_level_night_nurses = [
            n for n in nurses if n.is_mid_level and n.night_possible
        ]
        junior_night_nurses = [n for n in nurses if n.is_junior and n.night_possible]

        # 2단계: 시니어 그룹 공정성 최적화
        if len(senior_night_nurses) > 1:
            senior_night_counts = []
            for nurse in senior_night_nurses:
                night_count = 0
                for d in dates:
                    is_night = self.model.NewBoolVar(
                        f"senior_night_count_{nurse.name}_{d.day}"
                    )
                    self.model.Add(shifts[(nurse.name, d)] == 2).OnlyEnforceIf(is_night)
                    self.model.Add(shifts[(nurse.name, d)] != 2).OnlyEnforceIf(
                        is_night.Not()
                    )
                    night_count += is_night
                senior_night_counts.append(night_count)

            # 시니어 그룹 나이트 근무일 편차 계산
            max_senior_nights = self.model.NewIntVar(0, len(dates), "max_senior_nights")
            min_senior_nights = self.model.NewIntVar(0, len(dates), "min_senior_nights")
            self.model.AddMaxEquality(max_senior_nights, senior_night_counts)
            self.model.AddMinEquality(min_senior_nights, senior_night_counts)
            senior_night_span = self.model.NewIntVar(0, len(dates), "senior_night_span")
            self.model.Add(senior_night_span == max_senior_nights - min_senior_nights)

            # 편차 최소화를 위해 음수 가중치로 목표에 추가
            objective_terms.append(senior_night_span * -5)

        # 3단계: 미드레벨 그룹 공정성 최적화
        if len(mid_level_night_nurses) > 1:
            mid_level_night_counts = []
            for nurse in mid_level_night_nurses:
                night_count = 0
                for d in dates:
                    is_night = self.model.NewBoolVar(
                        f"mid_level_night_count_{nurse.name}_{d.day}"
                    )
                    self.model.Add(shifts[(nurse.name, d)] == 2).OnlyEnforceIf(is_night)
                    self.model.Add(shifts[(nurse.name, d)] != 2).OnlyEnforceIf(
                        is_night.Not()
                    )
                    night_count += is_night
                mid_level_night_counts.append(night_count)

            # 미드레벨 그룹 나이트 근무일 편차 계산
            max_mid_level_nights = self.model.NewIntVar(
                0, len(dates), "max_mid_level_nights"
            )
            min_mid_level_nights = self.model.NewIntVar(
                0, len(dates), "min_mid_level_nights"
            )
            self.model.AddMaxEquality(max_mid_level_nights, mid_level_night_counts)
            self.model.AddMinEquality(min_mid_level_nights, mid_level_night_counts)
            mid_level_night_span = self.model.NewIntVar(
                0, len(dates), "mid_level_night_span"
            )
            self.model.Add(
                mid_level_night_span == max_mid_level_nights - min_mid_level_nights
            )

            # 편차 최소화를 위해 음수 가중치로 목표에 추가
            objective_terms.append(mid_level_night_span * -5)

        # 4단계: 주니어 그룹 공정성 최적화
        if len(junior_night_nurses) > 1:
            junior_night_counts = []
            for nurse in junior_night_nurses:
                night_count = 0
                for d in dates:
                    is_night = self.model.NewBoolVar(
                        f"junior_night_count_{nurse.name}_{d.day}"
                    )
                    self.model.Add(shifts[(nurse.name, d)] == 2).OnlyEnforceIf(is_night)
                    self.model.Add(shifts[(nurse.name, d)] != 2).OnlyEnforceIf(
                        is_night.Not()
                    )
                    night_count += is_night
                junior_night_counts.append(night_count)

            # 주니어 그룹 나이트 근무일 편차 계산
            max_junior_nights = self.model.NewIntVar(0, len(dates), "max_junior_nights")
            min_junior_nights = self.model.NewIntVar(0, len(dates), "min_junior_nights")
            self.model.AddMaxEquality(max_junior_nights, junior_night_counts)
            self.model.AddMinEquality(min_junior_nights, junior_night_counts)
            junior_night_span = self.model.NewIntVar(0, len(dates), "junior_night_span")
            self.model.Add(junior_night_span == max_junior_nights - min_junior_nights)

            # 편차 최소화를 위해 음수 가중치로 목표에 추가 (주니어 그룹 공정성 강화)
            objective_terms.append(junior_night_span * -20)

        # 나이트 근무 팀 다양성 강화 (높은 우선순위 페널티 -20)
        teams = list({nurse.team for nurse in nurses if nurse.team != "-"})

        for d in dates:
            # 각 팀별로 나이트 근무 인원 계산
            for team in teams:
                team_night_nurses = [
                    n for n in nurses if n.team == team and n.night_possible
                ]
                if (
                    len(team_night_nurses) >= 2
                ):  # 해당 팀에 나이트 가능한 간호사가 2명 이상인 경우만
                    team_night_count = 0
                    for nurse in team_night_nurses:
                        is_night = self.model.NewBoolVar(
                            f"team_{team}_night_{nurse.name}_{d}"
                        )
                        self.model.Add(shifts[(nurse.name, d)] == 2).OnlyEnforceIf(
                            is_night
                        )
                        self.model.Add(shifts[(nurse.name, d)] != 2).OnlyEnforceIf(
                            is_night.Not()
                        )
                        team_night_count += is_night

                    # 같은 팀에서 2명 이상 나이트 근무하면 페널티
                    team_violation = self.model.NewBoolVar(f"team_{team}_violation_{d}")
                    self.model.Add(team_night_count >= 2).OnlyEnforceIf(team_violation)
                    self.model.Add(team_night_count < 2).OnlyEnforceIf(
                        team_violation.Not()
                    )

                    # 높은 페널티 부과
                    objective_terms.append(team_violation * -10)

        # OFF 수 최적화 (단순한 페널티 시스템)
        for nurse in nurses:
            off_count = 0
            for d in dates:
                is_off = self.model.NewBoolVar(f"obj_off_{nurse.name}_{d}")
                self.model.Add(shifts[(nurse.name, d)] == 3).OnlyEnforceIf(is_off)
                self.model.Add(shifts[(nurse.name, d)] != 3).OnlyEnforceIf(is_off.Not())
                off_count += is_off

            # holidays를 초과하는 OFF 1개당 -5점 페널티
            excess_offs = self.model.NewIntVar(
                0, len(dates), f"excess_offs_{nurse.name}"
            )
            self.model.Add(excess_offs == off_count - holidays)
            objective_terms.append(excess_offs * -5)

        # 팀 다양성 보상 (가중치 1) - Day, Evening 근무만
        teams_for_diversity = list(
            {nurse.team for nurse in nurses if nurse.team != "-"}
        )
        floater_nurses = [n for n in nurses if n.team == "-"]  # 플로터 간호사들

        for d in dates:
            for shift_type_int in [0, 1]:  # DAY, EVENING만 (NIGHT는 위에서 별도 처리)
                # 각 근무에 참여하는 팀의 다양성 계산
                for team in teams_for_diversity:
                    # 해당 팀 소속 간호사들
                    team_nurses = [n for n in nurses if n.team == team]

                    # 플로터 간호사들도 팀 다양성에 기여할 수 있음
                    all_contributing_nurses = team_nurses + floater_nurses

                    if all_contributing_nurses:
                        team_var = self.model.NewBoolVar(
                            f"team_{team}_{d}_{shift_type_int}"
                        )
                        team_participation_vars = []

                        for nurse in all_contributing_nurses:
                            nurse_in_shift = self.model.NewBoolVar(
                                f"{nurse.name}_in_{d}_{shift_type_int}_{team}"
                            )
                            self.model.Add(
                                shifts[(nurse.name, d)] == shift_type_int
                            ).OnlyEnforceIf(nurse_in_shift)
                            self.model.Add(
                                shifts[(nurse.name, d)] != shift_type_int
                            ).OnlyEnforceIf(nurse_in_shift.Not())
                            team_participation_vars.append(nurse_in_shift)

                        # 팀 또는 플로터에서 최소 1명이 참여하면 팀 참여로 간주
                        team_participation_count = sum(team_participation_vars)
                        self.model.Add(team_participation_count >= 1).OnlyEnforceIf(
                            team_var
                        )
                        self.model.Add(team_participation_count == 0).OnlyEnforceIf(
                            team_var.Not()
                        )

                        objective_terms.append(team_var)

        return sum(objective_terms) if objective_terms else self.model.NewConstant(0)

    def _shift_type_to_int(self, shift_type: ShiftType) -> int:
        """ShiftType을 정수로 변환"""
        mapping = {
            ShiftType.DAY: 0,
            ShiftType.EVENING: 1,
            ShiftType.NIGHT: 2,
            ShiftType.OFF: 3,
        }
        return mapping[shift_type]

    def _int_to_shift_type(self, value: int) -> ShiftType:
        """정수를 ShiftType으로 변환"""
        mapping = {
            0: ShiftType.DAY,
            1: ShiftType.EVENING,
            2: ShiftType.NIGHT,
            3: ShiftType.OFF,
        }
        return mapping[value]

    def _extract_schedule(
        self,
        nurses: list[Nurse],
        dates: list[date],
        shifts: dict,
        solver: cp_model.CpSolver,
    ) -> Schedule:
        """솔버 결과에서 스케줄 추출"""
        assignments = {}

        for nurse in nurses:
            assignments[nurse.name] = {}
            for d in dates:
                shift_value = solver.Value(shifts[(nurse.name, d)])
                assignments[nurse.name][d] = self._int_to_shift_type(shift_value)

        return Schedule(assignments=assignments)

    def _add_evening_day_constraint(
        self,
        nurses: list[Nurse],
        dates: list[date],
        previous_shifts: list[PreviousShift],
        shifts: dict,
    ):
        """Evening 근무 다음날 Day 근무 금지 제약 (월 경계 처리 포함)"""

        # 이전 달 근무 기록을 딕셔너리로 변환
        prev_shifts_dict = defaultdict(dict)
        for prev_shift in previous_shifts:
            prev_shifts_dict[prev_shift.nurse_name][prev_shift.date] = (
                prev_shift.shift_type
            )

        for nurse in nurses:
            # 월 경계 처리: 이전 달 마지막 날이 Evening이면 현재 달 첫날은 Day 근무 불가
            if dates:
                first_day_of_month = dates[0]
                prev_date = first_day_of_month - timedelta(days=1)

                # 이전 달 마지막 날의 근무를 확인
                prev_was_evening = (
                    prev_shifts_dict[nurse.name].get(prev_date) == ShiftType.EVENING
                )

                if prev_was_evening:
                    # 현재 달 첫날은 Day 근무 불가
                    self.model.Add(
                        shifts[(nurse.name, first_day_of_month)] != 0
                    )  # DAY = 0

            # 월 내부 처리: d일이 Evening이면 d+1일은 Day 근무 불가
            for i in range(len(dates) - 1):
                current_day = dates[i]
                next_day = dates[i + 1]

                # d일에 Evening 근무를 하는지 확인하는 불리언 변수
                is_evening_today = self.model.NewBoolVar(
                    f"is_evening_{nurse.name}_{current_day}"
                )
                self.model.Add(shifts[(nurse.name, current_day)] == 1).OnlyEnforceIf(
                    is_evening_today
                )
                self.model.Add(shifts[(nurse.name, current_day)] != 1).OnlyEnforceIf(
                    is_evening_today.Not()
                )

                # d+1일에 Day 근무를 하는지 확인하는 불리언 변수
                is_day_tomorrow = self.model.NewBoolVar(
                    f"is_day_{nurse.name}_{next_day}"
                )
                self.model.Add(shifts[(nurse.name, next_day)] == 0).OnlyEnforceIf(
                    is_day_tomorrow
                )
                self.model.Add(shifts[(nurse.name, next_day)] != 0).OnlyEnforceIf(
                    is_day_tomorrow.Not()
                )

                # Evening 근무 다음날 Day 근무 금지: not(is_evening_today) OR not(is_day_tomorrow)
                self.model.AddBoolOr([is_evening_today.Not(), is_day_tomorrow.Not()])

    def _add_training_charge_constraints(
        self, nurses: list[Nurse], dates: list[date], shifts: dict
    ):
        """training_charge 특수 제약 조건"""

        # 1. training_charge 간호사는 Evening 근무 불가
        for nurse in nurses:
            if nurse.role == RoleType.TRAINING_CHARGE:
                for d in dates:
                    self.model.Add(shifts[(nurse.name, d)] != 1)  # EVENING = 1

        # 2. training_charge 간호사끼리 동시 근무 불가 (같은 날, 같은 시프트)
        training_charge_nurses = [
            n for n in nurses if n.role == RoleType.TRAINING_CHARGE
        ]

        if len(training_charge_nurses) > 1:
            for d in dates:
                for shift_type in [0, 2]:  # DAY = 0, NIGHT = 2 (Evening은 이미 금지됨)
                    # 해당 날짜, 해당 시프트에 training_charge 간호사 수 계산
                    training_charge_count = 0
                    for nurse in training_charge_nurses:
                        is_training_charge_on_shift = self.model.NewBoolVar(
                            f"training_charge_{nurse.name}_{d}_{shift_type}"
                        )
                        self.model.Add(
                            shifts[(nurse.name, d)] == shift_type
                        ).OnlyEnforceIf(is_training_charge_on_shift)
                        self.model.Add(
                            shifts[(nurse.name, d)] != shift_type
                        ).OnlyEnforceIf(is_training_charge_on_shift.Not())
                        training_charge_count += is_training_charge_on_shift

                    # training_charge 간호사는 최대 1명까지만 동시 근무 가능
                    self.model.Add(training_charge_count <= 1)
