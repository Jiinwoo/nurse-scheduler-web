import uuid
from enum import Enum
from datetime import date
from typing import Optional, List

from pydantic import EmailStr
from sqlmodel import Field, Relationship, SQLModel, Column, Enum as SQLEnum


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
    name: Optional[str] = Field(default=None, max_length=255)
    experience: Optional[int] = Field(default=None, ge=0)
    team: Optional[str] = Field(default=None, max_length=50)
    night_possible: Optional[bool] = None
    role: Optional[RoleType] = None
    is_active: Optional[bool] = None


class Nurse(NurseBase, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    created_at: date = Field(default_factory=date.today)
    updated_at: date = Field(default_factory=date.today)

    # Relationships
    shift_requests: List["ShiftRequest"] = Relationship(back_populates="nurse", cascade_delete=True)
    previous_shifts: List["PreviousShift"] = Relationship(back_populates="nurse", cascade_delete=True)
    schedule_assignments: List["ScheduleAssignment"] = Relationship(back_populates="nurse")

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
    data: List[NursePublic]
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
    nurse: Optional[Nurse] = Relationship(back_populates="shift_requests")


class ShiftRequestPublic(ShiftRequestBase):
    id: uuid.UUID
    created_at: date


class ShiftRequestsPublic(SQLModel):
    data: List[ShiftRequestPublic]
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
    nurse: Optional[Nurse] = Relationship(back_populates="previous_shifts")


class PreviousShiftPublic(PreviousShiftBase):
    id: uuid.UUID


class PreviousShiftsPublic(SQLModel):
    data: List[PreviousShiftPublic]
    count: int


# Schedule Model
class ScheduleBase(SQLModel):
    year: int = Field(ge=2020, le=2100)
    month: int = Field(ge=1, le=12)
    holidays: int = Field(ge=0)
    holidays_over: int = Field(ge=0, default=3)
    status: ScheduleStatus = Field(
        default=ScheduleStatus.DRAFT,
        sa_column=Column(SQLEnum(ScheduleStatus))
    )


class ScheduleCreate(ScheduleBase):
    reduced_acting_dates: Optional[List[int]] = None
    num_solutions: int = Field(default=1, ge=1, le=10)


class ScheduleUpdate(SQLModel):
    status: Optional[ScheduleStatus] = None


class Schedule(ScheduleBase, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    created_at: date = Field(default_factory=date.today)
    created_by: Optional[uuid.UUID] = Field(foreign_key="user.id", nullable=True)

    # Relationships
    assignments: List["ScheduleAssignment"] = Relationship(back_populates="schedule", cascade_delete=True)
    creator: Optional[User] = Relationship()


class SchedulePublic(ScheduleBase):
    id: uuid.UUID
    created_at: date
    created_by: Optional[uuid.UUID]


class SchedulesPublic(SQLModel):
    data: List[SchedulePublic]
    count: int


# Schedule Assignment Model
class ScheduleAssignmentBase(SQLModel):
    schedule_id: uuid.UUID = Field(foreign_key="schedule.id")
    nurse_id: uuid.UUID = Field(foreign_key="nurse.id")
    assignment_date: date
    shift_type: ShiftType = Field(sa_column=Column(SQLEnum(ShiftType)))


class ScheduleAssignmentCreate(ScheduleAssignmentBase):
    pass


class ScheduleAssignment(ScheduleAssignmentBase, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)

    # Relationships
    schedule: Optional[Schedule] = Relationship(back_populates="assignments")
    nurse: Optional[Nurse] = Relationship(back_populates="schedule_assignments")


class ScheduleAssignmentPublic(ScheduleAssignmentBase):
    id: uuid.UUID


class ScheduleAssignmentsPublic(SQLModel):
    data: List[ScheduleAssignmentPublic]
    count: int


# Request/Response models for bulk operations
class BulkNurseCreate(SQLModel):
    nurses: List[NurseCreate]


class BulkShiftRequestCreate(SQLModel):
    requests: List[ShiftRequestCreate]


class BulkPreviousShiftCreate(SQLModel):
    shifts: List[PreviousShiftCreate]


class ScheduleGenerateRequest(SQLModel):
    year: int = Field(ge=2020, le=2100)
    month: int = Field(ge=1, le=12)
    holidays: int = Field(ge=0)
    holidays_over: int = Field(default=3, ge=0)
    num_solutions: int = Field(default=1, ge=1, le=10)
    reduced_acting_dates: Optional[List[int]] = None


class ScheduleWithAssignments(SchedulePublic):
    assignments: List[ScheduleAssignmentPublic]
