
from datetime import datetime
from pydantic import BaseModel, ConfigDict


class FacultyCreate(BaseModel):
    employee_code: str
    full_name: str
    email: str | None = None
    phone: str | None = None
    designation: str | None = None
    specialization: str | None = None
    availability_status: str = "Available"


class FacultyUpdate(BaseModel):
    employee_code: str | None = None
    full_name: str | None = None
    email: str | None = None
    phone: str | None = None
    designation: str | None = None
    specialization: str | None = None
    availability_status: str | None = None


class FacultyResponse(BaseModel):
    id: int
    employee_code: str
    full_name: str
    email: str | None = None
    phone: str | None = None
    designation: str | None = None
    specialization: str | None = None
    availability_status: str | None = None
    created_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class FacultyMutationResponse(BaseModel):
    message: str
    faculty: FacultyResponse
