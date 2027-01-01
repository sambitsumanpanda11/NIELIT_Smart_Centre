import re
from datetime import date, datetime
from typing import List, Optional
from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

USERNAME_REGEX = re.compile(r"^[a-zA-Z0-9._-]{3,40}$")
ALLOWED_ROLES = {"Administrator", "Faculty", "Staff"}
ALLOWED_STATUSES = {"Pending", "Approved", "Rejected", "Suspended"}
ALLOWED_GENDERS = {"Male", "Female", "Other", "Prefer not to say", ""}


def _clean_mobile(value: str) -> str:
    stripped = re.sub(r"[\s\-()]+", "", value.strip())
    digits = stripped[1:] if stripped.startswith("+") else stripped
    if not digits.isdigit() or len(digits) < 10 or len(digits) > 15:
        raise ValueError("Mobile number must contain 10 to 15 digits.")
    return value.strip()


def _validate_strong_password(value: str) -> str:
    if len(value) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if not any(c.isupper() for c in value):
        raise ValueError("Password must contain at least one uppercase letter.")
    if not any(c.islower() for c in value):
        raise ValueError("Password must contain at least one lowercase letter.")
    if not any(c.isdigit() for c in value):
        raise ValueError("Password must contain at least one number.")
    if not any(not c.isalnum() for c in value):
        raise ValueError("Password must contain at least one special character.")
    return value


class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=2, max_length=150)
    password: str = Field(..., min_length=1, max_length=200)
    remember_me: bool = False

    @field_validator("identifier")
    @classmethod
    def clean_identifier(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Email address or username is required.")
        return cleaned


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    mobile_number: str = Field(..., min_length=10, max_length=20)
    gender: str = Field(..., min_length=1, max_length=20)
    date_of_birth: Optional[date] = None
    username: str = Field(..., min_length=3, max_length=40)
    password: str = Field(..., min_length=8, max_length=128)
    confirm_password: str = Field(..., min_length=8, max_length=128)
    role: str = Field(default="Faculty", max_length=30)
    department: str = Field(..., min_length=2, max_length=100)
    designation_or_course: str = Field(..., min_length=2, max_length=150)
    address: Optional[str] = Field(default=None, max_length=500)
    employee_or_student_id: str = Field(..., min_length=2, max_length=80)
    email_otp_token: Optional[str] = Field(default=None, min_length=16, max_length=256)

    @field_validator("full_name", "department", "designation_or_course")
    @classmethod
    def strip_required_text(cls, v: str) -> str:
        cleaned = " ".join(v.strip().split())
        if len(cleaned) < 2:
            raise ValueError("This field must contain at least 2 characters.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: EmailStr) -> str:
        return str(v).strip().lower()

    @field_validator("mobile_number")
    @classmethod
    def validate_mobile(cls, v: str) -> str:
        return _clean_mobile(v)

    @field_validator("username")
    @classmethod
    def validate_username(cls, v: str) -> str:
        cleaned = v.strip()
        if not USERNAME_REGEX.match(cleaned):
            raise ValueError(
                "Username must be 3-40 characters (letters, numbers, dots, underscores, or hyphens)."
            )
        return cleaned

    @field_validator("password")
    @classmethod
    def validate_password(cls, v: str) -> str:
        return _validate_strong_password(v)

    @field_validator("gender")
    @classmethod
    def validate_gender(cls, v: str) -> str:
        cleaned = (v or "").strip()
        if not cleaned or cleaned not in {"Male", "Female", "Other", "Prefer not to say"}:
            raise ValueError("Gender is required.")
        return cleaned

    @field_validator("employee_or_student_id")
    @classmethod
    def validate_employee_id(cls, v: str) -> str:
        cleaned = (v or "").strip()
        if len(cleaned) < 2:
            raise ValueError("Employee ID is required.")
        return cleaned

    @field_validator("date_of_birth")
    @classmethod
    def validate_dob(cls, v: Optional[date]) -> Optional[date]:
        if v is None:
            return None
        today = date.today()
        if v >= today:
            raise ValueError("Date of birth must be in the past.")
        if (today.year - v.year) < 12:
            raise ValueError("Applicant must be at least 12 years old.")
        return v

    @field_validator("address")
    @classmethod
    def clean_optional_text(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None

    @model_validator(mode="after")
    def validate_passwords_match(self):
        if self.password != self.confirm_password:
            raise ValueError("Password and Confirm Password do not match.")
        return self


class UserProfileResponse(BaseModel):
    id: int
    username: str
    email: str
    full_name: str
    mobile_number: Optional[str] = None
    gender: Optional[str] = None
    date_of_birth: Optional[date] = None
    role: str
    requested_role: Optional[str] = None
    department: Optional[str] = None
    designation_or_course: Optional[str] = None
    address: Optional[str] = None
    employee_or_student_id: Optional[str] = None
    faculty_id: Optional[int] = None
    account_status: str = "Approved"
    status_reason: Optional[str] = None
    reviewed_by: Optional[int] = None
    reviewed_at: Optional[datetime] = None
    is_active: bool
    is_email_verified: bool
    last_login_at: Optional[datetime] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class RegisterResponse(BaseModel):
    message: str
    account_status: str
    email_verification_sent: bool
    email_service_configured: bool
    user: UserProfileResponse


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserProfileResponse


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(..., min_length=16, max_length=256)
    new_password: str = Field(..., min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def validate_password_strength(cls, v: str) -> str:
        return _validate_strong_password(v)


class VerifyEmailRequest(BaseModel):
    token: str = Field(..., min_length=16, max_length=256)


class ResendVerificationRequest(BaseModel):
    email: EmailStr


class VerifyEmailOTPRequest(BaseModel):
    email: EmailStr
    otp: str = Field(..., min_length=6, max_length=6)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: EmailStr) -> str:
        return str(v).strip().lower()

    @field_validator("otp")
    @classmethod
    def validate_otp(cls, v: str) -> str:
        if not v.isdigit():
            raise ValueError("OTP must contain exactly six digits.")
        return v


class ResendEmailOTPRequest(BaseModel):
    email: EmailStr

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: EmailStr) -> str:
        return str(v).strip().lower()


class PreRegisterSendOTPRequest(BaseModel):
    email: EmailStr
    full_name: Optional[str] = Field(default=None, max_length=150)
    username: Optional[str] = Field(default=None, max_length=40)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: EmailStr) -> str:
        return str(v).strip().lower()

    @field_validator("full_name", "username")
    @classmethod
    def strip_optional_text(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None

class AdminUserUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    email: Optional[EmailStr] = None
    mobile_number: Optional[str] = Field(default=None, max_length=20)
    gender: Optional[str] = Field(default=None, max_length=20)
    date_of_birth: Optional[date] = None
    username: Optional[str] = Field(default=None, min_length=3, max_length=40)
    role: Optional[str] = Field(default=None, max_length=30)
    department: Optional[str] = Field(default=None, max_length=100)
    designation_or_course: Optional[str] = Field(default=None, max_length=150)
    address: Optional[str] = Field(default=None, max_length=500)
    employee_or_student_id: Optional[str] = Field(default=None, max_length=80)
    account_status: Optional[str] = Field(default=None, max_length=20)
    status_reason: Optional[str] = Field(default=None, max_length=500)
    is_email_verified: Optional[bool] = None

    @field_validator("mobile_number")
    @classmethod
    def check_mobile(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        return _clean_mobile(v)

    @field_validator("username")
    @classmethod
    def check_username(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not USERNAME_REGEX.match(cleaned):
            raise ValueError("Invalid username format.")
        return cleaned

    @field_validator("role")
    @classmethod
    def check_role(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        if v not in ALLOWED_ROLES:
            raise ValueError(f"Role must be one of {', '.join(sorted(ALLOWED_ROLES))}.")
        return v

    @field_validator("account_status")
    @classmethod
    def check_status(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        if v not in ALLOWED_STATUSES:
            raise ValueError(f"Status must be one of {', '.join(sorted(ALLOWED_STATUSES))}.")
        return v


class UserStatusActionRequest(BaseModel):
    status_reason: Optional[str] = Field(default=None, max_length=500)
    assigned_role: Optional[str] = Field(default=None, max_length=30)

    @field_validator("assigned_role")
    @classmethod
    def validate_assigned_role(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        if v not in ALLOWED_ROLES:
            raise ValueError(f"Role must be one of {', '.join(sorted(ALLOWED_ROLES))}.")
        return v


class AuditLogResponse(BaseModel):
    id: int
    admin_user_id: Optional[int] = None
    admin_name: Optional[str] = None
    target_user_id: Optional[int] = None
    target_name: Optional[str] = None
    action: str
    details: Optional[str] = None
    ip_address: Optional[str] = None
    created_at: datetime


class UserStatsResponse(BaseModel):
    total_users: int
    active_users: int
    pending_approvals: int
    suspended_users: int
    rejected_users: int


class PaginatedUsersResponse(BaseModel):
    items: List[UserProfileResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
    stats: UserStatsResponse
