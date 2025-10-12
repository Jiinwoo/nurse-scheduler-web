import uuid
from datetime import date
from enum import Enum

from pydantic import EmailStr
from sqlmodel import Column, Field, Relationship, SQLModel
from sqlmodel import Enum as SQLEnum


# Shared properties
class UserBase(SQLModel):
    email: EmailStr = Field(unique=True, index=True, max_length=255)
    is_active: bool = True
    is_superuser: bool = False
    full_name: str | None = Field(default=None, max_length=255)


# Properties to receive via API on creation
class UserCreate(UserBase):
    password: str = Field(min_length=8, max_length=40)


class UserRegister(SQLModel):
    email: EmailStr = Field(max_length=255)
    password: str = Field(min_length=8, max_length=40)
    full_name: str | None = Field(default=None, max_length=255)


# Properties to receive via API on update, all are optional
class UserUpdate(UserBase):
    email: EmailStr | None = Field(default=None, max_length=255)  # type: ignore
    password: str | None = Field(default=None, min_length=8, max_length=40)


class UserUpdateMe(SQLModel):
    full_name: str | None = Field(default=None, max_length=255)
    email: EmailStr | None = Field(default=None, max_length=255)


class UpdatePassword(SQLModel):
    current_password: str = Field(min_length=8, max_length=40)
    new_password: str = Field(min_length=8, max_length=40)


# Database model, database table inferred from class name
class User(UserBase, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    hashed_password: str
    items: list["Item"] = Relationship(back_populates="owner", cascade_delete=True)


# Properties to return via API, id is always required
class UserPublic(UserBase):
    id: uuid.UUID


class UsersPublic(SQLModel):
    data: list[UserPublic]
    count: int


# Shared properties
class ItemBase(SQLModel):
    title: str = Field(min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=255)


# Properties to receive on item creation
class ItemCreate(ItemBase):
    pass


# Properties to receive on item update
class ItemUpdate(ItemBase):
    title: str | None = Field(default=None, min_length=1, max_length=255)  # type: ignore


# Database model, database table inferred from class name
class Item(ItemBase, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    owner_id: uuid.UUID = Field(
        foreign_key="user.id", nullable=False, ondelete="CASCADE"
    )
    owner: User | None = Relationship(back_populates="items")


# Properties to return via API, id is always required
class ItemPublic(ItemBase):
    id: uuid.UUID
    owner_id: uuid.UUID


class ItemsPublic(SQLModel):
    data: list[ItemPublic]
    count: int


# Generic message
class Message(SQLModel):
    message: str


# JSON payload containing access token
class Token(SQLModel):
    access_token: str
    token_type: str = "bearer"


# Contents of JWT token
class TokenPayload(SQLModel):
    sub: str | None = None


class NewPassword(SQLModel):
    token: str
    new_password: str = Field(min_length=8, max_length=40)


# ============= Nurse Scheduling Models =============


# Enums for Nurse Scheduling
class ShiftType(str, Enum):
    DAY = "D"
    EVENING = "E"
    NIGHT = "N"
    OFF = "O"


class RoleType(str, Enum):
    CHARGE = "charge"
    ACTING = "acting"
    TRAINING_CHARGE = "training_charge"


class ScheduleStatus(str, Enum):
    DRAFT = "draft"
    APPROVED = "approved"
    PUBLISHED = "published"


# Nurse Model
class NurseBase(SQLModel):
    name: str = Field(unique=True, index=True, max_length=255)
    experience: int = Field(ge=0)  # years of experience
    team: str = Field(max_length=50)
    night_possible: bool = Field(default=True)
    role: RoleType = Field(sa_column=Column(SQLEnum(RoleType)))
    is_active: bool = Field(default=True)


class NurseCreate(NurseBase):
    pass


class NurseUpdate(SQLModel):
    name: str | None = Field(default=None, max_length=255)
    experience: int | None = Field(default=None, ge=0)
    team: str | None = Field(default=None, max_length=50)
    night_possible: bool | None = None
    role: RoleType | None = None
    is_active: bool | None = None


class Nurse(NurseBase, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    created_at: date = Field(default_factory=date.today)
    updated_at: date = Field(default_factory=date.today)

    # Relationships
    shift_requests: list["ShiftRequest"] = Relationship(
        back_populates="nurse", cascade_delete=True
    )
    previous_shifts: list["PreviousShift"] = Relationship(
        back_populates="nurse", cascade_delete=True
    )
    schedule_assignments: list["ScheduleAssignment"] = Relationship(
        back_populates="nurse"
    )

    @property
    def is_senior(self) -> bool:
        return self.experience >= 5

    @property
    def is_mid_level(self) -> bool:
        return 3 <= self.experience <= 4

    @property
    def is_junior(self) -> bool:
        return self.experience <= 2


class NursePublic(NurseBase):
    id: uuid.UUID
    created_at: date
    updated_at: date


class NursesPublic(SQLModel):
    data: list[NursePublic]
    count: int


# Shift Request Model
class ShiftRequestBase(SQLModel):
    nurse_id: uuid.UUID = Field(foreign_key="nurse.id")
    request_date: date
    shift_type: ShiftType = Field(sa_column=Column(SQLEnum(ShiftType)))


class ShiftRequestCreate(ShiftRequestBase):
    pass


class ShiftRequest(ShiftRequestBase, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    created_at: date = Field(default_factory=date.today)

    # Relationships
    nurse: Nurse | None = Relationship(back_populates="shift_requests")


class ShiftRequestPublic(ShiftRequestBase):
    id: uuid.UUID
    created_at: date


class ShiftRequestsPublic(SQLModel):
    data: list[ShiftRequestPublic]
    count: int


# Previous Shift Model
class PreviousShiftBase(SQLModel):
    nurse_id: uuid.UUID = Field(foreign_key="nurse.id")
    shift_date: date
    shift_type: ShiftType = Field(sa_column=Column(SQLEnum(ShiftType)))
    month_year: str = Field(max_length=7)  # Format: "YYYY-MM"


class PreviousShiftCreate(PreviousShiftBase):
    pass


class PreviousShift(PreviousShiftBase, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)

    # Relationships
    nurse: Nurse | None = Relationship(back_populates="previous_shifts")


class PreviousShiftPublic(PreviousShiftBase):
    id: uuid.UUID


class PreviousShiftsPublic(SQLModel):
    data: list[PreviousShiftPublic]
    count: int


# Schedule Model
class ScheduleBase(SQLModel):
    year: int = Field(ge=2020, le=2100)
    month: int = Field(ge=1, le=12)
    holidays: int = Field(ge=0)
    holidays_over: int = Field(ge=0, default=3)
    status: ScheduleStatus = Field(
        default=ScheduleStatus.DRAFT, sa_column=Column(SQLEnum(ScheduleStatus))
    )


class ScheduleCreate(ScheduleBase):
    reduced_acting_dates: list[int] | None = None
    num_solutions: int = Field(default=1, ge=1, le=10)


class ScheduleUpdate(SQLModel):
    status: ScheduleStatus | None = None


class Schedule(ScheduleBase, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    created_at: date = Field(default_factory=date.today)
    created_by: uuid.UUID | None = Field(foreign_key="user.id", nullable=True)

    # Relationships
    assignments: list["ScheduleAssignment"] = Relationship(
        back_populates="schedule", cascade_delete=True
    )
    creator: User | None = Relationship()


class SchedulePublic(ScheduleBase):
    id: uuid.UUID
    created_at: date
    created_by: uuid.UUID | None


class SchedulesPublic(SQLModel):
    data: list[SchedulePublic]
    count: int


# Schedule Assignment Model
class ScheduleAssignmentBase(SQLModel):
    schedule_id: uuid.UUID = Field(foreign_key="schedule.id")
    nurse_id: uuid.UUID = Field(foreign_key="nurse.id")
    assignment_date: date
    shift_type: ShiftType = Field(sa_column=Column(SQLEnum(ShiftType)))


class ScheduleAssignmentCreate(ScheduleAssignmentBase):
    pass


class ScheduleAssignmentUpdate(SQLModel):
    shift_type: ShiftType = Field(sa_column=Column(SQLEnum(ShiftType)))


class ScheduleAssignment(ScheduleAssignmentBase, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)

    # Relationships
    schedule: Schedule | None = Relationship(back_populates="assignments")
    nurse: Nurse | None = Relationship(back_populates="schedule_assignments")


class ScheduleAssignmentPublic(ScheduleAssignmentBase):
    id: uuid.UUID


class ScheduleAssignmentsPublic(SQLModel):
    data: list[ScheduleAssignmentPublic]
    count: int


# Request/Response models for bulk operations
class BulkNurseCreate(SQLModel):
    nurses: list[NurseCreate]


class BulkShiftRequestCreate(SQLModel):
    requests: list[ShiftRequestCreate]


class BulkPreviousShiftCreate(SQLModel):
    shifts: list[PreviousShiftCreate]


class ScheduleGenerateRequest(SQLModel):
    year: int = Field(ge=2020, le=2100)
    month: int = Field(ge=1, le=12)
    holidays: int = Field(ge=0)
    holidays_over: int = Field(default=3, ge=0)
    num_solutions: int = Field(default=1, ge=1, le=10)
    reduced_acting_dates: list[int] | None = None


class ScheduleWithAssignments(SchedulePublic):
    assignments: list[ScheduleAssignmentPublic]


# Validation Models
class ConstraintViolation(SQLModel):
    """제약 조건 위반 정보"""

    constraint_type: str  # 제약 조건 이름
    severity: str  # "hard" or "soft"
    description: str  # 위반 내용 설명
    affected_items: list[str] = Field(default_factory=list)  # 영향받는 간호사/날짜


class ScheduleValidationResult(SQLModel):
    """스케줄 검증 결과"""

    is_valid: bool  # 하드 제약 조건을 모두 만족하는지 여부
    hard_constraints: list[ConstraintViolation] = Field(
        default_factory=list
    )  # 하드 제약 위반 목록
    soft_constraints: list[ConstraintViolation] = Field(
        default_factory=list
    )  # 소프트 제약 위반 목록
    score: int | None = None  # 소프트 제약 점수 (optional)


class AssignmentUpdateItem(SQLModel):
    """개별 근무 배정 수정 항목"""

    nurse_id: uuid.UUID
    assignment_date: date
    shift_type: ShiftType


class BulkAssignmentUpdateRequest(SQLModel):
    """벌크 근무 배정 수정 요청"""

    updates: list[AssignmentUpdateItem] = Field(min_length=1)


class BulkAssignmentUpdateResponse(SQLModel):
    """벌크 근무 배정 수정 응답"""

    updated_count: int
    assignments: list[ScheduleAssignmentPublic]
