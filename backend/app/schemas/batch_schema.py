from pydantic import BaseModel
from datetime import date


class BatchCreate(BaseModel):
    batch_code: str
    course_id: int
    room_id: int | None = None
    faculty_id: int | None = None
    batch_name: str | None = None
    student_count: int
    start_date: date | None = None
    end_date: date | None = None
    status: str = "Planned"


class BatchUpdate(BaseModel):
    batch_code: str | None = None
    course_id: int | None = None
    room_id: int | None = None
    faculty_id: int | None = None
    batch_name: str | None = None
    student_count: int | None = None
    start_date: date | None = None
    end_date: date | None = None
    status: str | None = None