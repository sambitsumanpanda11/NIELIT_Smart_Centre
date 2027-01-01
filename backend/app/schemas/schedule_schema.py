from pydantic import BaseModel
from datetime import date, time


class ScheduleCreate(BaseModel):
    batch_id: int
    room_id: int
    faculty_id: int
    schedule_date: date
    start_time: time
    end_time: time
    training_hours: float | None = None
    status: str = "Scheduled"


class ScheduleUpdate(BaseModel):
    batch_id: int | None = None
    room_id: int | None = None
    faculty_id: int | None = None
    schedule_date: date | None = None
    start_time: time | None = None
    end_time: time | None = None
    training_hours: float | None = None
    status: str | None = None