"""
Seminar Hall / Room Events router.

Guarantees:
- Uses Asia/Kolkata (IST) to classify current/upcoming events and reject past bookings.
- Acquires a PostgreSQL row lock (SELECT ... FOR UPDATE) on the parent Room row
  before checking overlaps so two simultaneous admin bookings cannot overlap.
- Back-to-back events (end_time == other.start_time) are ALLOWED.
- Re-runs the overlap check on edit and when restoring from 'Cancelled'.
- Requires non-blank title and organiser; rejects expected_attendees < 0.
- Warns when expected_attendees > room.capacity.
- Viewing requires login; creating/editing requires Administrator. No DELETE route.
"""

from datetime import date, datetime, time, timedelta, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app.core.deps import require_admin, require_authenticated
from app.database import get_db
from app.models.database_models import Room, RoomEvent

try:
    from zoneinfo import ZoneInfo
    IST_TZ = ZoneInfo("Asia/Kolkata")
except Exception:
    IST_TZ = timezone(timedelta(hours=5, minutes=30))

router = APIRouter(tags=["Room Events"])

EVENT_STATUSES = Literal["Scheduled", "Completed", "Cancelled"]


def _now_ist() -> datetime:
    return datetime.now(IST_TZ).replace(tzinfo=None)


def _actor(user) -> str:
    return (
        getattr(user, "full_name", None)
        or getattr(user, "username", None)
        or f"user:{getattr(user, 'id', 'unknown')}"
    )


def _classify_timing(ev: RoomEvent, now_ist: datetime) -> str:
    if ev.status == "Cancelled":
        return "cancelled"
    start_dt = datetime.combine(ev.event_date, ev.start_time)
    end_dt = datetime.combine(ev.event_date, ev.end_time)
    if start_dt <= now_ist < end_dt:
        return "current"
    if start_dt >= now_ist:
        return "upcoming"
    return "past"


def _serialize_event(ev: RoomEvent, capacity: int, now_ist: datetime) -> dict:
    return {
        "id": ev.id,
        "room_id": ev.room_id,
        "title": ev.title,
        "organiser": ev.organiser,
        "event_date": ev.event_date.isoformat(),
        "start_time": ev.start_time.strftime("%H:%M"),
        "end_time": ev.end_time.strftime("%H:%M"),
        "expected_attendees": ev.expected_attendees,
        "status": ev.status,
        "timing": _classify_timing(ev, now_ist),
        "capacity_warning": (
            f"Expected attendees ({ev.expected_attendees}) exceed room capacity ({capacity})."
            if capacity > 0 and ev.expected_attendees > capacity
            else None
        ),
        "created_by": ev.created_by,
    }


def _check_overlap_locked(
    db: Session,
    room_id: int,
    event_date: date,
    start_time: time,
    end_time: time,
    exclude_event_id: Optional[int] = None,
):
    """
    Caller MUST already hold a row lock on the Room row.
    Back-to-back events (end_time == other.start_time) are ALLOWED.
    """
    query = db.query(RoomEvent).filter(
        RoomEvent.room_id == room_id,
        RoomEvent.event_date == event_date,
        RoomEvent.status != "Cancelled",
        RoomEvent.start_time < end_time,
        RoomEvent.end_time > start_time,
    )
    if exclude_event_id is not None:
        query = query.filter(RoomEvent.id != exclude_event_id)

    conflict = query.first()
    if conflict is not None:
        raise HTTPException(
            status_code=409,
            detail=(
                f"Time slot {start_time.strftime('%H:%M')}-{end_time.strftime('%H:%M')} "
                f"overlaps with '{conflict.title}' ({conflict.start_time.strftime('%H:%M')}-"
                f"{conflict.end_time.strftime('%H:%M')})."
            ),
        )


class RoomEventCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=160)
    organiser: str = Field(..., min_length=1, max_length=120)
    event_date: date
    start_time: time
    end_time: time
    expected_attendees: int = Field(default=0, ge=0)

    @field_validator("title", "organiser")
    @classmethod
    def require_non_blank(cls, v: str) -> str:
        cleaned = " ".join(v.strip().split())
        if not cleaned:
            raise ValueError("Field is required and cannot be blank.")
        return cleaned


class RoomEventUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=160)
    organiser: Optional[str] = Field(default=None, min_length=1, max_length=120)
    event_date: Optional[date] = None
    start_time: Optional[time] = None
    end_time: Optional[time] = None
    expected_attendees: Optional[int] = Field(default=None, ge=0)
    status: Optional[EVENT_STATUSES] = None

    @field_validator("title", "organiser")
    @classmethod
    def clean_optional(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = " ".join(v.strip().split())
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned


@router.get("/rooms/{room_id}/events")
def list_room_events(
    room_id: int,
    db: Session = Depends(get_db),
    _user=Depends(require_authenticated),
):
    room = db.query(Room).filter(Room.id == room_id).first()
    if room is None:
        raise HTTPException(status_code=404, detail="Room not found.")

    now_ist = _now_ist()
    rows = (
        db.query(RoomEvent)
        .filter(RoomEvent.room_id == room_id)
        .order_by(RoomEvent.event_date.asc(), RoomEvent.start_time.asc())
        .all()
    )
    cap = int(room.capacity or 0)
    serialized = [_serialize_event(ev, cap, now_ist) for ev in rows]
    return {
        "status": "success",
        "timezone": "Asia/Kolkata",
        "now_ist": now_ist.isoformat(),
        "room_id": room.id,
        "room_code": room.room_number,
        "capacity": cap,
        "current": [e for e in serialized if e["timing"] == "current"],
        "upcoming": [e for e in serialized if e["timing"] == "upcoming"],
        "events": serialized,
    }


@router.post("/rooms/{room_id}/events", status_code=201)
def create_room_event(
    room_id: int,
    payload: RoomEventCreate,
    db: Session = Depends(get_db),
    current_user=Depends(require_admin),
):
    # Serialize concurrent bookings on this room using a DB row lock.
    room = db.query(Room).filter(Room.id == room_id).with_for_update().first()
    if room is None:
        raise HTTPException(status_code=404, detail="Room not found.")

    if payload.end_time <= payload.start_time:
        raise HTTPException(status_code=400, detail="end_time must be after start_time.")

    now_ist = _now_ist()
    if datetime.combine(payload.event_date, payload.start_time) < now_ist:
        raise HTTPException(status_code=400, detail="Cannot schedule an event in the past (Asia/Kolkata).")

    _check_overlap_locked(
        db=db,
        room_id=room.id,
        event_date=payload.event_date,
        start_time=payload.start_time,
        end_time=payload.end_time,
    )

    ev = RoomEvent(
        room_id=room.id,
        title=payload.title,
        organiser=payload.organiser,
        event_date=payload.event_date,
        start_time=payload.start_time,
        end_time=payload.end_time,
        expected_attendees=payload.expected_attendees,
        status="Scheduled",
        created_by=_actor(current_user),
        created_at=now_ist,
        updated_at=now_ist,
    )
    db.add(ev)
    db.commit()
    db.refresh(ev)

    cap = int(room.capacity or 0)
    return {
        "status": "success",
        "event": _serialize_event(ev, cap, now_ist),
    }


@router.put("/room-events/{event_id}")
def update_room_event(
    event_id: int,
    payload: RoomEventUpdate,
    db: Session = Depends(get_db),
    _current_user=Depends(require_admin),
):
    ev_lookup = db.query(RoomEvent).filter(RoomEvent.id == event_id).first()
    if ev_lookup is None:
        raise HTTPException(status_code=404, detail="Event not found.")

    # Row-lock parent Room before checking overlap (including restoring from Cancelled).
    room = db.query(Room).filter(Room.id == ev_lookup.room_id).with_for_update().first()
    ev = db.query(RoomEvent).filter(RoomEvent.id == event_id).with_for_update().first()

    updates = payload.model_dump(exclude_unset=True)
    next_date = updates.get("event_date", ev.event_date)
    next_start = updates.get("start_time", ev.start_time)
    next_end = updates.get("end_time", ev.end_time)
    next_status = updates.get("status", ev.status)

    if next_end <= next_start:
        raise HTTPException(status_code=400, detail="end_time must be after start_time.")

    if next_status != "Cancelled":
        _check_overlap_locked(
            db=db,
            room_id=room.id,
            event_date=next_date,
            start_time=next_start,
            end_time=next_end,
            exclude_event_id=ev.id,
        )

    now_ist = _now_ist()
    for field, value in updates.items():
        setattr(ev, field, value)
    ev.updated_at = now_ist

    db.commit()
    db.refresh(ev)

    cap = int(room.capacity or 0)
    return {
        "status": "success",
        "event": _serialize_event(ev, cap, now_ist),
    }
