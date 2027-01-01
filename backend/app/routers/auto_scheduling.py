
from datetime import date, datetime, time, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import inspect
from sqlalchemy.orm import Session

from app.core.room_classification import is_teaching_room
from app.database import get_db
from app.models.database_models import Room, Batch, Faculty, Schedule

router = APIRouter(
    prefix="/auto-scheduling",
    tags=["Automatic Scheduling"],
)


# Read a model attribute using common field-name alternatives.
def get_value(obj, *names, default=None):
    for name in names:
        if hasattr(obj, name):
            value = getattr(obj, name)
            if value is not None:
                return value
    return default


def has_column(model, name):
    return name in {column.key for column in inspect(model).columns}


def parse_time(value):
    if isinstance(value, time):
        return value

    if isinstance(value, str):
        return time.fromisoformat(value)

    raise ValueError("Unsupported time format in a schedule record.")


def overlaps(start_a, end_a, start_b, end_b):
    # Adjacent sessions such as 09:00–10:00 and 10:00–11:00 are allowed.
    return start_a < end_b and start_b < end_a


class AutoScheduleRequest(BaseModel):
    batch_id: int = Field(gt=0)
    faculty_id: int = Field(gt=0)
    schedule_date: date
    duration_hours: float = Field(gt=0, le=8)
    preferred_start: time = time(9, 0)
    preferred_end: time = time(17, 0)
    limit: int = Field(default=10, ge=1, le=50)


@router.post("/recommendations")
def recommend_schedule(
    request: AutoScheduleRequest,
    db: Session = Depends(get_db),
):
    # 1. Validate the selected batch and faculty.
    batch = db.query(Batch).filter(
        Batch.id == request.batch_id
    ).first()

    if batch is None:
        raise HTTPException(status_code=404, detail="Batch not found.")

    faculty = db.query(Faculty).filter(
        Faculty.id == request.faculty_id
    ).first()

    if faculty is None:
        raise HTTPException(status_code=404, detail="Faculty not found.")

    if request.preferred_end <= request.preferred_start:
        raise HTTPException(
            status_code=400,
            detail="Preferred end time must be after start time.",
        )

    duration_minutes = round(request.duration_hours * 60)

    if abs(duration_minutes - request.duration_hours * 60) > 0.001:
        raise HTTPException(
            status_code=400,
            detail="Duration must be representable in minutes.",
        )

    window_start = datetime.combine(
        request.schedule_date, request.preferred_start
    )
    window_end = datetime.combine(
        request.schedule_date, request.preferred_end
    )

    if window_start + timedelta(minutes=duration_minutes) > window_end:
        raise HTTPException(
            status_code=400,
            detail="The requested duration does not fit in the preferred time window.",
        )

    # 2. Read batch size and room capacity using common column names.
    batch_size = get_value(
        batch, "batch_size", "student_count", "number_of_students",
        "strength", "total_students", "capacity"
    )

    if batch_size is None:
        raise HTTPException(
            status_code=422,
            detail=(
                "Could not determine batch size. Check the Batch model "
                "and add its actual student-count field to the code."
            ),
        )

    # 3. Load active schedules and candidate rooms ONCE (avoids N+1 queries inside loop).
    raw_day_schedules = db.query(Schedule).filter(
        Schedule.schedule_date == request.schedule_date
    ).all()

    active_intervals = []
    for existing in raw_day_schedules:
        status = str(get_value(existing, "status", default="Scheduled")).lower()
        if status in {"cancelled", "canceled"}:
            continue
        active_intervals.append({
            "room_id": get_value(existing, "room_id"),
            "faculty_id": get_value(existing, "faculty_id"),
            "batch_id": get_value(existing, "batch_id"),
            "start": parse_time(get_value(existing, "start_time")),
            "end": parse_time(get_value(existing, "end_time")),
        })

    candidate_rooms = []
    for room in db.query(Room).all():
        if not is_teaching_room(get_value(room, "room_type")):
            continue
        room_status = str(get_value(room, "status", default="Active")).strip().lower()
        if room_status in {"maintenance", "inactive"}:
            continue
        capacity = get_value(
            room, "capacity", "seating_capacity",
            "max_capacity", "room_capacity"
        )
        if capacity is None or int(capacity) < int(batch_size):
            continue
        room_id = get_value(room, "id")
        room_name = get_value(
            room, "room_name", "name", "room_number",
            "room_code", default=f"Room {room_id}"
        )
        candidate_rooms.append({
            "room_id": room_id,
            "room_name": str(room_name),
            "capacity": int(capacity),
        })

    recommendations = []
    slot_start = window_start

    # Examine potential start times in 30-minute increments.
    while slot_start + timedelta(minutes=duration_minutes) <= window_end:
        slot_end = slot_start + timedelta(minutes=duration_minutes)
        candidate_start = slot_start.time()
        candidate_end = slot_end.time()

        # Reject slot if faculty OR batch is already teaching/scheduled.
        slot_blocked = any(
            overlaps(candidate_start, candidate_end, item["start"], item["end"])
            and (
                item["faculty_id"] == request.faculty_id
                or item["batch_id"] == request.batch_id
            )
            for item in active_intervals
        )

        if not slot_blocked:
            for room_info in candidate_rooms:
                room_id = room_info["room_id"]
                room_busy = any(
                    item["room_id"] == room_id
                    and overlaps(candidate_start, candidate_end, item["start"], item["end"])
                    for item in active_intervals
                )

                if not room_busy:
                    recommendations.append({
                        "room_id": room_id,
                        "room_name": room_info["room_name"],
                        "capacity": room_info["capacity"],
                        "batch_size": int(batch_size),
                        "schedule_date": request.schedule_date.isoformat(),
                        "start_time": candidate_start.isoformat(),
                        "end_time": candidate_end.isoformat(),
                        "duration_hours": request.duration_hours,
                        "faculty_id": request.faculty_id,
                        "batch_id": request.batch_id,
                        "room_capacity_waste": room_info["capacity"] - int(batch_size),
                    })

        slot_start += timedelta(minutes=30)

    # Rank recommendations by best capacity fit, then earliest time.
    recommendations.sort(
        key=lambda item: (
            item["room_capacity_waste"],
            item["start_time"],
            item["room_id"],
        )
    )

    return {
        "requested_date": request.schedule_date.isoformat(),
        "batch_id": request.batch_id,
        "faculty_id": request.faculty_id,
        "duration_hours": request.duration_hours,
        "recommendation_count": len(recommendations[:request.limit]),
        "recommendations": recommendations[:request.limit],
        "message": (
            "Available scheduling options found."
            if recommendations
            else "No available room and time slot meets these requirements."
        ),
    }
