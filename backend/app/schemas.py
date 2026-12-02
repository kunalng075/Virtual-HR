from datetime import date, time
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator

from .validators import validate_email_address, validate_strong_password

RequiredStr = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
OptionalStr = Annotated[str, StringConstraints(strip_whitespace=True)]
TaskStatus = Literal["Pending", "In Progress", "Completed"]
InterviewMode = Literal["Voice", "Video", "Chat"]
InterviewStatus = Literal["Scheduled", "In Progress", "Completed", "Cancelled"]
UserRole = Literal["employer", "virtual_hr"]


class LoginRequest(BaseModel):
    email: RequiredStr
    password: RequiredStr

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        return validate_email_address(value)


class RegisterRequest(BaseModel):
    name: RequiredStr = Field(..., min_length=2, max_length=120)
    email: RequiredStr = Field(..., max_length=254)
    password: str
    confirm_password: str
    role: UserRole
    job_title: OptionalStr = Field(default="", max_length=120)

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        return validate_email_address(value)

    @field_validator("password")
    @classmethod
    def check_password(cls, value: str) -> str:
        return validate_strong_password(value)

    @model_validator(mode="after")
    def check_passwords_match(self):
        if self.password != self.confirm_password:
            raise ValueError("Passwords do not match. Enter the same password in both fields.")
        return self


class ForgotPasswordRequest(BaseModel):
    email: RequiredStr

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        return validate_email_address(value)


class ForgotPasswordResponse(BaseModel):
    message: str
    delivery_channel: Literal["email", "local_preview"]
    verification_code: str | None = None
    expires_in_minutes: int = 15


class ResetPasswordRequest(BaseModel):
    email: RequiredStr
    verification_code: RequiredStr = Field(..., min_length=4, max_length=32)
    new_password: str
    confirm_password: str

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        return validate_email_address(value)

    @field_validator("new_password")
    @classmethod
    def check_password(cls, value: str) -> str:
        return validate_strong_password(value)

    @model_validator(mode="after")
    def check_passwords_match(self):
        if self.new_password != self.confirm_password:
            raise ValueError("Passwords do not match. Enter the same password in both fields.")
        return self


class ProfileUpdateRequest(BaseModel):
    name: RequiredStr = Field(..., min_length=2, max_length=120)
    email: RequiredStr = Field(..., max_length=254)
    job_title: OptionalStr = Field(default="", max_length=120)
    phone: OptionalStr = Field(default="", max_length=50)
    current_password: str | None = None
    new_password: str | None = None
    confirm_password: str | None = None

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        return validate_email_address(value)

    @field_validator("new_password")
    @classmethod
    def check_new_password(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        return validate_strong_password(value)

    @model_validator(mode="after")
    def check_password_change(self):
        if self.new_password:
            if not self.current_password:
                raise ValueError("Current password is required before setting a new password.")
            if self.confirm_password is not None and self.new_password != self.confirm_password:
                raise ValueError("New password and confirmation do not match.")
        return self


class UserOut(BaseModel):
    id: int
    name: str
    email: str
    role: UserRole
    job_title: str = ""
    phone: str = ""
    created_at: str = ""
    tasks_count: int = 0
    pending_tasks_count: int = 0
    in_progress_tasks_count: int = 0
    completed_tasks_count: int = 0
    candidates_count: int = 0
    interviews_count: int = 0
    team_hr_count: int = 0


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class VirtualHrUserOut(BaseModel):
    id: int
    name: str
    email: str
    job_title: str = ""


class TaskCreate(BaseModel):
    title: RequiredStr = Field(..., max_length=200)
    description: RequiredStr = Field(..., max_length=2000)
    assigned_to_id: int = Field(..., gt=0)
    due_date: RequiredStr

    @field_validator("due_date")
    @classmethod
    def validate_due_date(cls, value: str) -> str:
        try:
            date.fromisoformat(value)
        except ValueError as exc:
            raise ValueError("due_date must be in YYYY-MM-DD format") from exc
        return value


class TaskUpdate(BaseModel):
    title: RequiredStr = Field(..., max_length=200)
    description: RequiredStr = Field(..., max_length=2000)
    assigned_to_id: int = Field(..., gt=0)
    due_date: RequiredStr

    @field_validator("due_date")
    @classmethod
    def validate_due_date(cls, value: str) -> str:
        try:
            date.fromisoformat(value)
        except ValueError as exc:
            raise ValueError("due_date must be in YYYY-MM-DD format") from exc
        return value


class TaskStatusUpdate(BaseModel):
    status: TaskStatus
    progress_note: OptionalStr = Field(default="", max_length=1000)


class TaskOut(BaseModel):
    id: int
    title: str
    description: str
    assigned_to_id: int
    assigned_person_name: str
    due_date: str
    status: TaskStatus
    progress_note: str = ""
    updated_at: str


class CandidateCreate(BaseModel):
    name: RequiredStr = Field(..., max_length=150)
    contact_details: RequiredStr = Field(..., max_length=300)
    notes: OptionalStr = Field(default="", max_length=1000)


class CandidateUpdate(BaseModel):
    name: RequiredStr = Field(..., max_length=150)
    contact_details: RequiredStr = Field(..., max_length=300)
    notes: OptionalStr = Field(default="", max_length=1000)


class CandidateOut(BaseModel):
    id: int
    name: str
    contact_details: str
    notes: str = ""
    interviews_count: int = 0


class InterviewCreate(BaseModel):
    candidate_id: int = Field(..., gt=0)
    interview_date: RequiredStr
    interview_time: RequiredStr
    interview_mode: InterviewMode
    task_id: int | None = Field(default=None, gt=0)
    notes: OptionalStr = Field(default="", max_length=2000)

    @field_validator("interview_date")
    @classmethod
    def validate_interview_date(cls, value: str) -> str:
        try:
            date.fromisoformat(value)
        except ValueError as exc:
            raise ValueError("interview_date must be in YYYY-MM-DD format") from exc
        return value

    @field_validator("interview_time")
    @classmethod
    def validate_interview_time(cls, value: str) -> str:
        try:
            parsed = time.fromisoformat(value)
        except ValueError as exc:
            raise ValueError("interview_time must be in HH:MM format") from exc
        return parsed.strftime("%H:%M")


class InterviewUpdate(BaseModel):
    candidate_id: int | None = Field(default=None, gt=0)
    task_id: int | None = Field(default=None, gt=0)
    status: InterviewStatus | None = None
    interview_mode: InterviewMode | None = None
    interview_date: str | None = None
    interview_time: str | None = None
    notes: OptionalStr | None = Field(default=None, max_length=2000)

    @field_validator("interview_date")
    @classmethod
    def validate_interview_date(cls, value: str | None) -> str | None:
        if value is None:
            return None
        try:
            date.fromisoformat(value)
        except ValueError as exc:
            raise ValueError("interview_date must be in YYYY-MM-DD format") from exc
        return value

    @field_validator("interview_time")
    @classmethod
    def validate_interview_time(cls, value: str | None) -> str | None:
        if value is None:
            return None
        try:
            parsed = time.fromisoformat(value)
        except ValueError as exc:
            raise ValueError("interview_time must be in HH:MM format") from exc
        return parsed.strftime("%H:%M")


class InterviewOut(BaseModel):
    id: int
    candidate_id: int
    candidate_name: str
    candidate_contact: str
    task_id: int | None
    task_title: str | None = None
    scheduled_by_name: str = ""
    interview_date: str
    interview_time: str
    interview_mode: InterviewMode
    status: InterviewStatus
    notes: str = ""
    updated_at: str = ""


class InterviewMessageCreate(BaseModel):
    body: RequiredStr = Field(..., max_length=2000)


class InterviewMessageOut(BaseModel):
    id: int
    interview_id: int
    sender_id: int
    sender_name: str
    body: str
    created_at: str
