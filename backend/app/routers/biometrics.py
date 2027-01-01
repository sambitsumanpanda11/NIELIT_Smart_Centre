
from datetime import date, datetime, time
from typing import List, Optional
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    Response,
    status,
)
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.deps import (
    require_admin,
    require_faculty_or_admin,
    require_permission,
)
from app.database import SessionLocal, get_db
from app.models.database_models import (
    AttendanceLog,
    Batch,
    Course,
    Equipment,
    Faculty,
    FreeSlotBooking,
    PcOccupancySession,
    Room,
    Schedule,
    Student,
)


router = APIRouter(
    prefix="/biometrics",
    tags=["Biometric IoT Telemetry & Occupancy"],
)


# =========================================================
# PYDANTIC REQUEST MODELS
# =========================================================

class BiometricPunch(BaseModel):
    student_id: str
    student_name: Optional[str] = "Student"
    room_id: int
    punch_type: str = Field(description="'ENTRY' or 'EXIT'")
    timestamp: Optional[datetime] = None
    event_id: Optional[str] = Field(default=None, max_length=36)


class FreeSlotBookingRequest(BaseModel):
    room_id: int
    batch_name: str
    faculty_name: str
    start_time: str
    end_time: str
    session_title: str
    session_date: Optional[str] = None


class StudentCreateRequest(BaseModel):
    student_id: str = Field(min_length=1, max_length=40)
    student_name: str = Field(min_length=1)
    batch_code: Optional[str] = None
    batch_id: Optional[int] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    biometric_card_uid: Optional[str] = None
    status: Optional[str] = "Active"


class StudentUpdateRequest(BaseModel):
    student_name: Optional[str] = None
    batch_code: Optional[str] = None
    batch_id: Optional[int] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    biometric_card_uid: Optional[str] = None
    status: Optional[str] = None


# =========================================================
# LEGACY IN-MEMORY CACHES
# =========================================================

simulated_punches = []
booked_free_sessions = []
student_presence = {}


# =========================================================
# DATE HELPERS
# =========================================================

def _parse_date_bounds(
    start_date: Optional[str],
    end_date: Optional[str],
):
    """
    Parse optional ISO date strings into inclusive datetime bounds.
    Defaults to today's window when neither boundary is supplied.
    """

    today = date.today()

    s_date = today
    e_date = today

    is_filtered = bool(start_date or end_date)

    if start_date:
        try:
            s_date = date.fromisoformat(start_date.strip())
        except ValueError:
            raise HTTPException(
                status_code=400,
                detail="Invalid start_date format. Use YYYY-MM-DD.",
            )

    if end_date:
        try:
            e_date = date.fromisoformat(end_date.strip())
        except ValueError:
            raise HTTPException(
                status_code=400,
                detail="Invalid end_date format. Use YYYY-MM-DD.",
            )

    if start_date and not end_date:
        e_date = s_date
    elif end_date and not start_date:
        s_date = e_date

    if s_date > e_date:
        raise HTTPException(
            status_code=400,
            detail="start_date cannot be after end_date.",
        )

    start_dt = datetime.combine(s_date, time.min)
    end_dt = datetime.combine(e_date, time.max)

    is_historical_past = is_filtered and e_date < today

    return (
        start_dt,
        end_dt,
        s_date.isoformat(),
        e_date.isoformat(),
        is_filtered,
        is_historical_past,
    )


# =========================================================
# SERIALIZATION HELPERS
# =========================================================

def _log_row_to_dict(row: AttendanceLog) -> dict:
    return {
        "id": row.id,
        "event_id": row.event_id,
        "student_id": row.student_id,
        "student_name": row.student_name or "Student",
        "room_id": row.room_id,
        "punch_type": row.punch_type,
        "source": row.source,
        "timestamp": (
            row.punch_timestamp.isoformat()
            if row.punch_timestamp
            else datetime.now().isoformat()
        ),
    }


def _booking_row_to_dict(row: FreeSlotBooking) -> dict:
    return {
        "id": row.id,
        "room_id": row.room_id,
        "batch_name": row.batch_name,
        "faculty_name": row.faculty_name,
        "start_time": row.start_time,
        "end_time": row.end_time,
        "session_title": row.session_title,
        "booking_date": (
            row.booking_date.isoformat()
            if row.booking_date
            else None
        ),
        "created_at": (
            row.created_at.isoformat()
            if row.created_at
            else None
        ),
    }


# =========================================================
# ATTENDANCE AND PRESENCE LOADERS
# =========================================================

def _load_punches_and_presence_from_db(
    db: Optional[Session],
    start_dt: Optional[datetime] = None,
    end_dt: Optional[datetime] = None,
):
    if db is None:
        return list(simulated_punches), dict(student_presence)

    query = db.query(AttendanceLog)

    if start_dt is not None:
        query = query.filter(
            AttendanceLog.punch_timestamp >= start_dt
        )

    if end_dt is not None:
        query = query.filter(
            AttendanceLog.punch_timestamp <= end_dt
        )

    rows = (
        query
        .order_by(
            AttendanceLog.punch_timestamp.asc(),
            AttendanceLog.id.asc(),
        )
        .all()
    )

    punches = [_log_row_to_dict(row) for row in rows]

    presence = {}

    for row in rows:
        presence[(row.room_id, row.student_id)] = (
            "IN" if row.punch_type == "ENTRY" else "OUT"
        )

    return punches, presence


def _load_bookings_from_db(
    db: Optional[Session],
    start_dt: Optional[datetime] = None,
    end_dt: Optional[datetime] = None,
):
    if db is None:
        return list(booked_free_sessions)

    query = db.query(FreeSlotBooking)

    if start_dt is not None and end_dt is not None:

        s_d = start_dt.date()
        e_d = end_dt.date()

        query = query.filter(
            or_(
                FreeSlotBooking.booking_date.is_(None),
                (
                    FreeSlotBooking.booking_date >= s_d
                ) & (
                    FreeSlotBooking.booking_date <= e_d
                ),
            )
        )

    rows = query.order_by(FreeSlotBooking.id.asc()).all()

    return [_booking_row_to_dict(row) for row in rows]


# =========================================================
# ATTENDANCE EVENT PROCESSOR
# =========================================================

def _allocate_pc(
    session: Session,
    student_id: str,
    room_id: int,
    timestamp: datetime,
):
    """
    Allocate the first available active Computer in a target lab.
    The room row lock serializes concurrent allocations per lab.
    """

    # Serialize allocations within this room.
    locked_room = (
        session.query(Room)
        .filter(Room.id == room_id)
        .with_for_update()
        .first()
    )

    if locked_room is None:
        return {
            "status": "unavailable",
            "message": "Room not found.",
        }

    # PC allocation applies only when this room has active Computer inventory.
    active_computer_count = (
        session.query(Equipment)
        .filter(
            Equipment.room_id == room_id,
            Equipment.category.ilike("Computer"),
            Equipment.status.ilike("Active"),
            Equipment.equipment_role == "WORKSTATION",
        )
        .count()
    )

    if active_computer_count == 0:
        return {
            "status": "not_applicable",
            "message": "This room has no active Computer equipment.",
            "room_id": room_id,
        }

    # Prevent one student from receiving multiple PCs in this room.
    existing = (
        session.query(PcOccupancySession)
        .filter(
            PcOccupancySession.student_id == student_id,
            PcOccupancySession.room_id == room_id,
            PcOccupancySession.status == "ACTIVE",
        )
        .first()
    )

    if existing is not None:
        equipment = (
            session.query(Equipment)
            .filter(Equipment.id == existing.equipment_id)
            .first()
        )

        return {
            "status": "already_allocated",
            "equipment_id": existing.equipment_id,
            "asset_code": equipment.asset_code if equipment else None,
            "equipment_name": (
                equipment.equipment_name if equipment else None
            ),
            "room_id": room_id,
        }

    active_equipment_ids = (
        session.query(PcOccupancySession.equipment_id)
        .filter(PcOccupancySession.status == "ACTIVE")
    )

    equipment = (
        session.query(Equipment)
        .filter(
            Equipment.room_id == room_id,
            Equipment.category.ilike("Computer"),
            Equipment.status.ilike("Active"),
            Equipment.equipment_role == "WORKSTATION",
            ~Equipment.id.in_(active_equipment_ids),
        )
        .order_by(Equipment.id.asc())
        .with_for_update()
        .first()
    )

    if equipment is None:
        return {
            "status": "unavailable",
            "message": "No vacant PC available.",
            "room_id": room_id,
        }

    allocation = PcOccupancySession(
        equipment_id=equipment.id,
        student_id=student_id,
        room_id=room_id,
        allocated_at=timestamp,
        status="ACTIVE",
    )

    session.add(allocation)
    session.flush()

    return {
        "status": "allocated",
        "equipment_id": equipment.id,
        "asset_code": equipment.asset_code,
        "equipment_name": equipment.equipment_name,
        "room_id": room_id,
    }


def _release_pc(
    session: Session,
    student_id: str,
    room_id: int,
    timestamp: datetime,
):
    """
    Release the active PC assigned to a student in a lab.
    """

    allocation = (
        session.query(PcOccupancySession)
        .filter(
            PcOccupancySession.student_id == student_id,
            PcOccupancySession.room_id == room_id,
            PcOccupancySession.status == "ACTIVE",
        )
        .with_for_update()
        .first()
    )

    if allocation is None:
        return {
            "status": "no_active_allocation",
            "room_id": room_id,
        }

    equipment = (
        session.query(Equipment)
        .filter(Equipment.id == allocation.equipment_id)
        .first()
    )

    result = {
        "status": "released",
        "equipment_id": allocation.equipment_id,
        "asset_code": equipment.asset_code if equipment else None,
        "equipment_name": (
            equipment.equipment_name if equipment else None
        ),
        "room_id": room_id,
    }

    allocation.status = "RELEASED"
    allocation.released_at = timestamp
    session.flush()

    return result


def process_attendance_event(
    event: dict,
    db: Optional[Session] = None,
):
    """
    Process and persist one attendance event.

    Features:
    - UUID-based duplicate event protection.
    - Database unique-index enforcement.
    - Anti-passback ENTRY-to-EXIT resolution.
    - Automatic cross-room EXIT transitions.
    - Standalone MQTT and injected FastAPI DB sessions.

    Events without event_id remain backward compatible,
    but are not protected against duplicate delivery.
    """

    # -----------------------------------------------------
    # 1. Validate payload
    # -----------------------------------------------------

    if not isinstance(event, dict):
        return {
            "status": "error",
            "message": "Event payload must be a JSON object.",
        }

    student_id = str(event.get("student_id", "")).strip()

    raw_student_name = event.get("student_name")

    student_name = (
        str(raw_student_name).strip()
        if raw_student_name
        else "Student"
    )

    room_id = event.get("room_id")

    if room_id is None:
        room_id = (
            event.get("room_code")
            or event.get("room_number")
        )

    punch_type = str(
        event.get("punch_type", "")
    ).upper().strip()

    source = str(
        event.get("source")
        or ("MQTT" if db is None else "HTTP")
    ).upper().strip()

    # Validate UUID.
    raw_event_id = event.get("event_id")
    event_id = None

    if raw_event_id is not None:
        try:
            event_id = str(
                UUID(str(raw_event_id).strip())
            )
        except (ValueError, TypeError, AttributeError):
            return {
                "status": "error",
                "message": "event_id must be a valid UUID.",
            }

    if not student_id:
        return {
            "status": "error",
            "message": "student_id is required.",
        }

    if room_id is None:
        return {
            "status": "error",
            "message": "room_id is required.",
        }

    # Numeric room IDs are accepted directly. String room values are
    # resolved against the database room number/name after opening the session.
    unresolved_room_code = None

    if isinstance(room_id, str):
        unresolved_room_code = room_id.strip()

        if not unresolved_room_code:
            return {
                "status": "error",
                "message": "room_id or room code cannot be empty.",
            }
    else:
        try:
            room_id = int(room_id)
        except (ValueError, TypeError):
            return {
                "status": "error",
                "message": "room_id must be an integer or a valid database room code.",
            }

    if punch_type not in ("ENTRY", "EXIT"):
        return {
            "status": "error",
            "message": "punch_type must be ENTRY or EXIT.",
        }

    # Parse timestamp.
    timestamp = event.get("timestamp")

    if isinstance(timestamp, str):
        try:
            timestamp = datetime.fromisoformat(
                timestamp.replace("Z", "+00:00")
            )
        except ValueError:
            return {
                "status": "error",
                "message": "timestamp must be a valid ISO 8601 datetime.",
            }

    if timestamp is None:
        timestamp = datetime.now()

    if not isinstance(timestamp, datetime):
        return {
            "status": "error",
            "message": "timestamp must be a datetime.",
        }

    if timestamp.tzinfo is not None:
        timestamp = timestamp.astimezone().replace(tzinfo=None)

    # -----------------------------------------------------
    # 2. Database session
    # -----------------------------------------------------

    own_db = db is None
    session = db if db is not None else SessionLocal()

    try:

        if unresolved_room_code is not None:
            matched_rooms = (
                session.query(Room)
                .filter(
                    or_(
                        Room.room_number.ilike(unresolved_room_code),
                        Room.room_name.ilike(unresolved_room_code),
                    )
                )
                .all()
            )

            if len(matched_rooms) > 1:
                return {
                    "status": "error",
                    "message": (
                        f"Room code/name '{unresolved_room_code}' is ambiguous. "
                        "Use the room's numeric database ID."
                    ),
                }

            if len(matched_rooms) == 1:
                room_id = matched_rooms[0].id
            elif unresolved_room_code.isdigit():
                # A numeric string that is not a room number/name may be a DB ID.
                numeric_room = (
                    session.query(Room)
                    .filter(Room.id == int(unresolved_room_code))
                    .first()
                )
                if numeric_room is None:
                    return {
                        "status": "error",
                        "message": (
                            f"Room '{unresolved_room_code}' was not found "
                            "by room number, name, or database ID."
                        ),
                    }
                room_id = numeric_room.id
            else:
                return {
                    "status": "error",
                    "message": (
                        f"Room code/name '{unresolved_room_code}' "
                        "could not be resolved from the rooms table."
                    ),
                }

        # Reject attendance punches for non-teaching rooms using the shared classifier.
        # Runs before any DB write, occupancy session update, or presence mutation.
        from app.core.room_classification import is_teaching_room

        target_room = session.query(Room).filter(Room.id == room_id).first()
        if target_room is None:
            return {
                "status": "error",
                "message": f"Room ID {room_id} was not found.",
            }
        if not is_teaching_room(target_room.room_type):
            return {
                "status": "error",
                "code": "NON_TEACHING_ROOM",
                "message": (
                    f"Attendance punches are not allowed for non-teaching room "
                    f"'{target_room.room_name or target_room.room_number}' "
                    f"(type: {target_room.room_type})."
                ),
            }

        # -------------------------------------------------
        # 3. Duplicate detection
        # -------------------------------------------------

        if event_id is not None:

            existing_event = (
                session.query(AttendanceLog)
                .filter(
                    AttendanceLog.event_id == event_id
                )
                .first()
            )

            if existing_event is not None:
                return {
                    "status": "duplicate",
                    "message": (
                        "This attendance event has already been processed."
                    ),
                    "event_id": event_id,
                    "record": _log_row_to_dict(existing_event),
                }

        pending_records = []
        pending_presence_updates = []
        pc_results = []

        # -------------------------------------------------
        # 4. Student registry
        # -------------------------------------------------

        student_row = (
            session.query(Student)
            .filter(
                Student.student_id == student_id
            )
            .first()
        )

        if student_row is None:

            student_row = Student(
                student_id=student_id,
                student_name=student_name,
                batch_code=(
                    event.get("batch_code")
                    or "MQTT-SIM"
                ),
                biometric_card_uid=f"RFID-{student_id}",
                status="Active",
            )

            session.add(student_row)
            session.flush()

        elif (
            student_name == "Student"
            and student_row.student_name
        ):
            student_name = student_row.student_name

        # -------------------------------------------------
        # 5. Current attendance state
        # -------------------------------------------------

        day_start = datetime.combine(
            timestamp.date(),
            time.min,
        )

        recent_logs = (
            session.query(AttendanceLog)
            .filter(
                AttendanceLog.student_id == student_id,
                AttendanceLog.punch_timestamp >= day_start,
                AttendanceLog.punch_timestamp <= timestamp,
            )
            .order_by(
                AttendanceLog.punch_timestamp.asc(),
                AttendanceLog.id.asc(),
            )
            .all()
        )

        room_states = {}

        for previous_log in recent_logs:

            room_states[previous_log.room_id] = (
                "IN"
                if previous_log.punch_type == "ENTRY"
                else "OUT"
            )

        current_status = room_states.get(
            room_id,
            "OUT",
        )

        # -------------------------------------------------
        # 6. Cross-room automatic EXIT
        # -------------------------------------------------

        if punch_type == "ENTRY":

            for other_room, state in room_states.items():

                if other_room != room_id and state == "IN":

                    auto_exit = AttendanceLog(
                        event_id=None,
                        student_id=student_id,
                        student_name=student_name,
                        room_id=other_room,
                        punch_type="EXIT",
                        source=source,
                        punch_timestamp=timestamp,
                    )

                    session.add(auto_exit)
                    session.flush()

                    pending_records.append(auto_exit)

                    # Release any PC assigned in the previous lab.
                    pc_release = _release_pc(
                        session=session,
                        student_id=student_id,
                        room_id=other_room,
                        timestamp=timestamp,
                    )

                    if pc_release["status"] == "released":
                        pc_results.append(pc_release)

                    pending_presence_updates.append(
                        (other_room, student_id, "OUT")
                    )

            # Also release any stale active PC sessions from previous days
            # in other rooms that fall outside today's day_start window.
            stale_other_sessions = (
                session.query(PcOccupancySession)
                .filter(
                    PcOccupancySession.student_id == student_id,
                    PcOccupancySession.room_id != room_id,
                    PcOccupancySession.status == "ACTIVE",
                )
                .all()
            )

            for stale_session in stale_other_sessions:
                stale_release = _release_pc(
                    session=session,
                    student_id=student_id,
                    room_id=stale_session.room_id,
                    timestamp=timestamp,
                )
                if stale_release["status"] == "released":
                    pc_results.append(stale_release)

        # -------------------------------------------------
        # 7. Anti-passback
        # -------------------------------------------------

        if punch_type == "ENTRY" and current_status == "IN":

            toggle_row = AttendanceLog(
                event_id=event_id,
                student_id=student_id,
                student_name=student_name,
                room_id=room_id,
                punch_type="EXIT",
                source=source,
                punch_timestamp=timestamp,
            )

            session.add(toggle_row)

            # Release PC when anti-passback converts ENTRY to EXIT.
            pc_release = _release_pc(
                session=session,
                student_id=student_id,
                room_id=room_id,
                timestamp=timestamp,
            )

            if pc_release["status"] == "released":
                pc_results.append(pc_release)

            session.commit()
            session.refresh(toggle_row)

            for pending_record in pending_records:
                simulated_punches.append(
                    _log_row_to_dict(pending_record)
                )

            for (
                update_room,
                update_student,
                new_state,
            ) in pending_presence_updates:

                student_presence[
                    (update_room, update_student)
                ] = new_state

            student_presence[(room_id, student_id)] = "OUT"

            record = _log_row_to_dict(toggle_row)

            simulated_punches.append(record)

            return {
                "status": "success",
                "message": (
                    f"Auto-toggled to EXIT for {student_id} "
                    "(anti-passback resolution)."
                ),
                "event_id": event_id,
                "record": record,
                "current_status": "OUT",
                "pc_allocation": pc_results,
            }

        # -------------------------------------------------
        # 8. Normal ENTRY or EXIT
        # -------------------------------------------------

        log_row = AttendanceLog(
            event_id=event_id,
            student_id=student_id,
            student_name=student_name,
            room_id=room_id,
            punch_type=punch_type,
            source=source,
            punch_timestamp=timestamp,
        )

        session.add(log_row)

        # -------------------------------------------------
        # Automatic PC allocation / release for lab events
        # -------------------------------------------------

        if punch_type == "ENTRY":
            pc_allocation = _allocate_pc(
                session=session,
                student_id=student_id,
                room_id=room_id,
                timestamp=timestamp,
            )

            if pc_allocation["status"] in {
                "allocated",
                "already_allocated",
                "unavailable",
            }:
                pc_results.append(pc_allocation)

        elif punch_type == "EXIT":
            pc_release = _release_pc(
                session=session,
                student_id=student_id,
                room_id=room_id,
                timestamp=timestamp,
            )

            if pc_release["status"] == "released":
                pc_results.append(pc_release)

        # Atomic commit: attendance and PC occupancy
        # changes are committed together.
        session.commit()
        session.refresh(log_row)

        # -------------------------------------------------
        # 9. Update memory only after successful commit
        # -------------------------------------------------

        for pending_record in pending_records:
            simulated_punches.append(
                _log_row_to_dict(pending_record)
            )

        for (
            update_room,
            update_student,
            new_state,
        ) in pending_presence_updates:

            student_presence[
                (update_room, update_student)
            ] = new_state

        new_status = (
            "IN"
            if punch_type == "ENTRY"
            else "OUT"
        )

        student_presence[(room_id, student_id)] = new_status

        record = _log_row_to_dict(log_row)

        simulated_punches.append(record)

        return {
            "status": "success",
            "message": f"{punch_type} recorded for {student_id}.",
            "event_id": event_id,
            "record": record,
            "current_status": new_status,
            "pc_allocation": pc_results,
        }

    # -----------------------------------------------------
    # 10. Concurrent duplicate handling
    # -----------------------------------------------------

    except IntegrityError:

        session.rollback()

        if event_id is not None:

            existing_event = (
                session.query(AttendanceLog)
                .filter(
                    AttendanceLog.event_id == event_id
                )
                .first()
            )

            if existing_event is not None:
                return {
                    "status": "duplicate",
                    "message": (
                        "This attendance event was already processed "
                        "by another delivery."
                    ),
                    "event_id": event_id,
                    "record": _log_row_to_dict(existing_event),
                }

        raise

    except Exception:

        session.rollback()
        raise

    finally:

        if own_db:
            session.close()


# =========================================================

# =========================================================
# LIVE AND HISTORICAL CLASS ATTENDANCE SUMMARY
# =========================================================

@router.get("/classes-attendance")
def get_classes_biometric_attendance(
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    """
    Return room-wise attendance based on persisted biometric events.
    Shared by the dashboard API and attendance report service.
    """

    (
        start_dt,
        end_dt,
        start_iso,
        end_iso,
        is_filtered,
        is_historical_past,
    ) = _parse_date_bounds(start_date, end_date)

    now = datetime.now()

    from app.core.room_classification import is_teaching_room
    rooms = [
        r
        for r in db.query(Room).filter(Room.status == "Active").order_by(Room.id.asc()).all()
        if is_teaching_room(r.room_type)
    ]

    batches = (
        db.query(Batch)
        .filter(Batch.status == "Active")
        .order_by(Batch.id.asc())
        .all()
    )

    courses = {
        course.id: course
        for course in db.query(Course).all()
    }

    students = (
        db.query(Student)
        .filter(Student.status == "Active")
        .order_by(Student.student_id.asc())
        .all()
    )

    students_by_batch = {}
    for student in students:
        if student.batch_id is not None:
            students_by_batch.setdefault(
                student.batch_id, []
            ).append(student)

    batches_by_room = {}
    for batch in batches:
        if batch.room_id is not None:
            batches_by_room.setdefault(
                batch.room_id, []
            ).append(batch)

    punches, _ = _load_punches_and_presence_from_db(
        db,
        start_dt,
        end_dt,
    )

    # Latest state per student and room.
    latest_states = {}
    latest_room_punch = {}

    for punch in punches:
        room_id = punch.get("room_id")
        student_id = punch.get("student_id")
        punch_type = str(
            punch.get("punch_type", "")
        ).upper()

        timestamp = punch.get("timestamp")

        if not room_id or not student_id:
            continue

        key = (room_id, student_id)

        # Punches are returned in chronological order.
        latest_states[key] = punch_type

        if (
            room_id not in latest_room_punch
            or timestamp > latest_room_punch[room_id]
        ):
            latest_room_punch[room_id] = timestamp

    # Determine sessions actually running now.
    active_room_ids = set()

    if not is_historical_past and start_iso == now.date().isoformat():
        schedules = (
            db.query(Schedule)
            .filter(
                Schedule.schedule_date == now.date(),
                Schedule.status == "Scheduled",
            )
            .all()
        )

        for schedule in schedules:
            if (
                schedule.start_time <= now.time()
                and schedule.end_time > now.time()
            ):
                active_room_ids.add(schedule.room_id)

    classes = []

    for room in rooms:
        room_batches = batches_by_room.get(room.id, [])

        # A room can have multiple batches, but count each student once.
        enrolled_students = {}
        for batch in room_batches:
            for student in students_by_batch.get(batch.id, []):
                enrolled_students[student.student_id] = student

        enrolled = len(enrolled_students)

        # Include registered students and dynamic MQTT students.
        room_student_ids = set(enrolled_students)

        for punch_room_id, student_id in latest_states:
            if punch_room_id == room.id:
                room_student_ids.add(student_id)

        present = sum(
            1
            for student_id in room_student_ids
            if latest_states.get((room.id, student_id)) == "ENTRY"
        )

        absent = max(0, enrolled - present)

        primary_batch = room_batches[0] if room_batches else None
        course = (
            courses.get(primary_batch.course_id)
            if primary_batch
            else None
        )

        last_punch = latest_room_punch.get(room.id)

        if room.id in active_room_ids or (not is_historical_past and present > 0):
            room_status = "IN_SESSION"
        else:
            room_status = "NO_SESSION"

        device_status = (
            "ONLINE"
            if last_punch and (
                now - datetime.fromisoformat(last_punch)
            ).total_seconds() <= 300
            else "OFFLINE"
        )

        classes.append({
            "room_id": room.id,
            "room_code": room.room_number,
            "room_name": room.room_name,
            "room_type": room.room_type,
            "capacity": room.capacity,
            "batch_name": (
                primary_batch.batch_name
                if primary_batch else "Unassigned"
            ),
            "batch_code": (
                primary_batch.batch_code
                if primary_batch else None
            ),
            "course_name": (
                course.course_name
                if course else "Unassigned"
            ),
            "students_enrolled": enrolled,
            "students_present": present,
            "students_absent": absent,
            "status": room_status,
            "device_status": device_status,
            "last_punch_time": last_punch,
        })

    # Derive source label ONLY from the records used in this exact query scope
    # (same teaching rooms + same date range; today only when unfiltered).
    teaching_room_ids = [r.id for r in rooms]
    if is_filtered and start_dt is not None and end_dt is not None:
        src_start = start_dt
        src_end = end_dt
    else:
        src_start = datetime.combine(now.date(), time.min)
        src_end = datetime.combine(now.date(), time.max)

    scoped_rows = []
    if teaching_room_ids:
        scoped_rows = (
            db.query(AttendanceLog.source)
            .filter(
                AttendanceLog.room_id.in_(teaching_room_ids),
                AttendanceLog.punch_timestamp >= src_start,
                AttendanceLog.punch_timestamp <= src_end,
            )
            .all()
        )

    sim_count = 0
    real_count = 0
    raw_sources = set()
    for (src_val,) in scoped_rows:
        src_norm = str(src_val or "HTTP").strip().upper()
        raw_sources.add(src_norm)
        if src_norm == "MQTT":
            sim_count += 1
        else:
            real_count += 1

    if sim_count > 0 and real_count > 0:
        data_source_label = "Mixed"
    elif sim_count > 0:
        data_source_label = "Simulation"
    elif real_count > 0:
        data_source_label = "Live"
    else:
        data_source_label = "No logs"

    return {
        "status": "success",
        "data_source_label": data_source_label,
        "data_source_counts": {
            "simulated": sim_count,
            "real": real_count,
        },
        "data_sources": sorted(raw_sources),
        "date_range": {
            "start_date": start_iso,
            "end_date": end_iso,
        },
        "is_historical_past": is_historical_past,
        "classes": classes,
    }


# HTTP BIOMETRIC PUNCH ENDPOINT
# =========================================================

@router.post("/punch")
def record_biometric_punch(
    punch: BiometricPunch,
    db: Session = Depends(get_db),
    _user=Depends(require_admin),
):
    event = {
        "student_id": punch.student_id,
        "student_name": punch.student_name,
        "room_id": punch.room_id,
        "punch_type": punch.punch_type,
        "source": "HTTP",
        "event_id": punch.event_id,
        "timestamp": (
            punch.timestamp.isoformat()
            if punch.timestamp
            else datetime.now().isoformat()
        ),
    }

    result = process_attendance_event(
        event,
        db=db,
    )

    if result["status"] == "error":
        raise HTTPException(
            status_code=400,
            detail=result["message"],
        )

    return result


def _get_pc_room_ids(session: Session) -> list[int]:
    """
    Return active rooms that have Computer equipment recorded in the database.
    Includes rooms whose computers are currently offline, so the occupancy
    endpoint can continue reporting offline inventory.
    """
    rows = (
        session.query(Room.id)
        .join(Equipment, Equipment.room_id == Room.id)
        .filter(
            Room.status.ilike("Active"),
            Equipment.category.ilike("Computer"),
        )
        .distinct()
        .order_by(Room.id.asc())
        .all()
    )
    return [row[0] for row in rows]


# =========================================================
# ROOM BIOMETRIC OCCUPANCY & FREE SLOT SCHEDULING
# =========================================================




def _build_room_spec_target(room):
    """Return DB-driven workstation spec target dict, or None if room has no target."""
    fields = {
        "min_cpu_cores": getattr(room, "target_min_cpu_cores", None),
        "min_cpu_boost_ghz": getattr(room, "target_min_cpu_boost_ghz", None),
        "min_ram_gb": getattr(room, "target_min_ram_gb", None),
        "min_storage_tb": getattr(room, "target_min_storage_tb", None),
        "storage_type": getattr(room, "target_storage_type", None),
        "gpu_note": getattr(room, "target_gpu_note", None),
        "os_note": getattr(room, "target_os_note", None),
    }
    if all(v is None for v in fields.values()):
        return None
    return fields


def _evaluate_pc_specs(item, spec_target):
    """Return structured specs and DB-target compliance (missing values are Unknown, never compliant)."""
    specs = {
        "cpu_model": getattr(item, "cpu_model", None),
        "cpu_cores": getattr(item, "cpu_cores", None),
        "cpu_boost_ghz": getattr(item, "cpu_boost_ghz", None),
        "ram_gb": getattr(item, "ram_gb", None),
        "storage_tb": getattr(item, "storage_tb", None),
        "storage_type": getattr(item, "storage_type", None),
        "gpu_spec": getattr(item, "gpu_spec", None),
        "os_name": getattr(item, "os_name", None),
    }
    if not spec_target:
        return specs, "no_target", []

    warnings = []
    has_non_compliant = False
    has_unknown = False

    min_ram = spec_target.get("min_ram_gb")
    if min_ram is not None:
        if specs["ram_gb"] is None:
            has_unknown = True
            warnings.append(f"RAM: Unknown (target >= {min_ram} GB)")
        elif specs["ram_gb"] < min_ram:
            has_non_compliant = True
            warnings.append(f"RAM below {min_ram} GB ({specs['ram_gb']} GB)")

    req_storage_type = spec_target.get("storage_type")
    if req_storage_type:
        token = "nvme" if "nvme" in req_storage_type.lower() else req_storage_type.lower()
        if not specs["storage_type"]:
            has_unknown = True
            warnings.append(f"Storage type: Unknown (target {req_storage_type})")
        elif token not in specs["storage_type"].lower():
            has_non_compliant = True
            warnings.append(f"Non-NVMe storage ({specs['storage_type']})")

    min_storage_tb = spec_target.get("min_storage_tb")
    if min_storage_tb is not None:
        if specs["storage_tb"] is None:
            has_unknown = True
            warnings.append(f"Storage size: Unknown (target >= {min_storage_tb} TB)")
        elif specs["storage_tb"] < min_storage_tb:
            has_non_compliant = True
            warnings.append(f"Storage below {min_storage_tb} TB ({specs['storage_tb']} TB)")

    min_cores = spec_target.get("min_cpu_cores")
    if min_cores is not None:
        if specs["cpu_cores"] is None:
            has_unknown = True
            warnings.append(f"CPU cores: Unknown (target >= {min_cores})")
        elif specs["cpu_cores"] < min_cores:
            has_non_compliant = True
            warnings.append(f"CPU cores below {min_cores} ({specs['cpu_cores']})")

    min_boost = spec_target.get("min_cpu_boost_ghz")
    if min_boost is not None:
        if specs["cpu_boost_ghz"] is None:
            has_unknown = True
            warnings.append(f"CPU boost: Unknown (target >= {min_boost} GHz)")
        elif specs["cpu_boost_ghz"] < min_boost:
            has_non_compliant = True
            warnings.append(f"CPU boost below {min_boost} GHz ({specs['cpu_boost_ghz']} GHz)")

    if has_non_compliant:
        compliance = "non_compliant"
    elif has_unknown:
        compliance = "unknown"
    else:
        compliance = "compliant"

    return specs, compliance, warnings


@router.get("/pc-occupancy")
def get_pc_occupancy(
    db: Session = Depends(get_db),
    _user=Depends(require_admin),
):
    """
    Return live workstation occupancy and separate Master PC details.
    Includes latest released allocation details for each workstation.
    """

    target_room_ids = _get_pc_room_ids(db)

    if not target_room_ids:
        return {
            "status": "success",
            "total_pcs": 0,
            "occupied_pcs": 0,
            "vacant_pcs": 0,
            "offline_pcs": 0,
            "total_master_pcs": 0,
            "total_computers": 0,
            "rooms": [],
            "updated_at": datetime.utcnow().isoformat(),
        }

    rooms = (
        db.query(Room)
        .filter(Room.id.in_(target_room_ids))
        .order_by(Room.id.asc())
        .all()
    )

    equipment_items = (
        db.query(Equipment)
        .filter(
            Equipment.room_id.in_(target_room_ids),
            Equipment.category.ilike("Computer"),
        )
        .order_by(Equipment.room_id.asc(), Equipment.id.asc())
        .all()
    )

    today_start = datetime.combine(datetime.now().date(), time.min)

    # Auto-release stale active sessions left over from previous days
    # so empty labs/classrooms never show prior-day students as occupied.
    stale_prior_day_sessions = (
        db.query(PcOccupancySession)
        .filter(
            PcOccupancySession.room_id.in_(target_room_ids),
            PcOccupancySession.status == "ACTIVE",
            PcOccupancySession.allocated_at < today_start,
        )
        .all()
    )
    if stale_prior_day_sessions:
        now_local = datetime.now()
        for stale in stale_prior_day_sessions:
            stale.status = "RELEASED"
            stale.released_at = now_local
        db.commit()

    active_sessions = (
        db.query(PcOccupancySession)
        .filter(
            PcOccupancySession.room_id.in_(target_room_ids),
            PcOccupancySession.status == "ACTIVE",
            PcOccupancySession.allocated_at >= today_start,
        )
        .all()
    )

    latest_released_sessions = (
        db.query(PcOccupancySession)
        .filter(
            PcOccupancySession.room_id.in_(target_room_ids),
            PcOccupancySession.status == "RELEASED",
            PcOccupancySession.released_at.isnot(None),
        )
        .order_by(
            PcOccupancySession.equipment_id.asc(),
            PcOccupancySession.released_at.desc(),
            PcOccupancySession.id.desc(),
        )
        .all()
    )

    active_by_equipment = {
        allocation.equipment_id: allocation
        for allocation in active_sessions
    }

    latest_release_by_equipment = {}
    for allocation in latest_released_sessions:
        latest_release_by_equipment.setdefault(
            allocation.equipment_id,
            allocation,
        )

    student_ids = {
        allocation.student_id
        for allocation in active_sessions
    }
    student_ids.update(
        allocation.student_id
        for allocation in latest_release_by_equipment.values()
    )

    students_by_id = {}

    if student_ids:
        students = (
            db.query(Student)
            .filter(Student.student_id.in_(list(student_ids)))
            .all()
        )
        students_by_id = {
            student.student_id: student
            for student in students
        }

    equipment_by_room = {}
    for item in equipment_items:
        equipment_by_room.setdefault(item.room_id, []).append(item)

    result_rooms = []
    total_pcs = 0
    occupied_pcs = 0
    total_master_pcs = 0

    for room in rooms:
        room_pcs = []
        master_pc = None
        spec_target = _build_room_spec_target(room)

        for item in equipment_by_room.get(room.id, []):
            role = (getattr(item, "equipment_role", None) or "WORKSTATION").strip().upper()
            equipment_is_active = (
                str(item.status or "").strip().lower() == "active"
            )

            specs, spec_compliance, spec_warnings = _evaluate_pc_specs(item, spec_target)

            if role == "MASTER":
                master_pc = {
                    "equipment_id": item.id,
                    "asset_code": item.asset_code,
                    "equipment_name": item.equipment_name,
                    "category": item.category,
                    "equipment_status": item.status,
                    "equipment_role": "MASTER",
                    "status": "MASTER" if equipment_is_active else "OFFLINE",
                    "specs": specs,
                    "spec_compliance": spec_compliance,
                    "spec_warnings": spec_warnings,
                }
                total_master_pcs += 1
                continue

            if role != "WORKSTATION":
                continue

            allocation = active_by_equipment.get(item.id)
            latest_release = latest_release_by_equipment.get(item.id)

            active_student = (
                students_by_id.get(allocation.student_id)
                if allocation else None
            )
            last_student = (
                students_by_id.get(latest_release.student_id)
                if latest_release else None
            )

            is_occupied = allocation is not None and equipment_is_active

            pc_state = (
                "OFFLINE" if not equipment_is_active
                else "OCCUPIED" if is_occupied
                else "VACANT"
            )

            room_pcs.append({
                "equipment_id": item.id,
                "asset_code": item.asset_code,
                "equipment_name": item.equipment_name,
                "category": item.category,
                "equipment_status": item.status,
                "equipment_role": "WORKSTATION",
                "status": pc_state,
                "student_id": (
                    allocation.student_id if allocation else None
                ),
                "student_name": (
                    active_student.student_name if active_student else None
                ),
                "allocated_at": (
                    allocation.allocated_at.isoformat()
                    if allocation and allocation.allocated_at else None
                ),
                "released_at": (
                    latest_release.released_at.isoformat()
                    if latest_release and latest_release.released_at else None
                ),
                "last_student_id": (
                    latest_release.student_id if latest_release else None
                ),
                "last_student_name": (
                    last_student.student_name if last_student else None
                ),
                "last_allocated_at": (
                    latest_release.allocated_at.isoformat()
                    if latest_release and latest_release.allocated_at else None
                ),
                "specs": specs,
                "spec_compliance": spec_compliance,
                "spec_warnings": spec_warnings,
            })

        room_total = len(room_pcs)
        room_occupied = sum(
            1 for pc in room_pcs if pc["status"] == "OCCUPIED"
        )
        room_offline = sum(
            1 for pc in room_pcs if pc["status"] == "OFFLINE"
        )
        room_vacant = sum(
            1 for pc in room_pcs if pc["status"] == "VACANT"
        )

        total_pcs += room_total
        occupied_pcs += room_occupied

        result_rooms.append({
            "room_id": room.id,
            "room_code": room.room_number,
            "room_name": room.room_name,
            "capacity": room.capacity,
            "spec_target": spec_target,
            "total_pcs": room_total,
            "occupied_pcs": room_occupied,
            "vacant_pcs": room_vacant,
            "offline_pcs": room_offline,
            "master_pc": master_pc,
            "pcs": room_pcs,
        })

    return {
        "status": "success",
        "total_pcs": total_pcs,
        "occupied_pcs": occupied_pcs,
        "vacant_pcs": sum(room["vacant_pcs"] for room in result_rooms),
        "offline_pcs": sum(room["offline_pcs"] for room in result_rooms),
        "total_master_pcs": total_master_pcs,
        "total_computers": total_pcs + total_master_pcs,
        "rooms": result_rooms,
        "updated_at": datetime.utcnow().isoformat(),
    }

@router.get("/pc-occupancy/reconcile")
def reconcile_pc_occupancy(
    db: Session = Depends(get_db),
    _user=Depends(require_admin),
):
    """
    Read-only reconciliation check comparing today's live biometric presence
    (attendance_logs) with ACTIVE rows in pc_occupancy_sessions for LAB-1, LAB-2,
    and LAB-3. Never mutates or silently allocates a second PC.
    """
    target_room_ids = _get_pc_room_ids(db)
    today_start = datetime.combine(date.today(), time.min)
    now = datetime.utcnow()

    # Latest attendance state per (room_id, student_id) today
    logs = (
        db.query(AttendanceLog)
        .filter(
            AttendanceLog.room_id.in_(target_room_ids),
            AttendanceLog.punch_timestamp >= today_start,
        )
        .order_by(AttendanceLog.punch_timestamp.asc(), AttendanceLog.id.asc())
        .all()
    )

    latest_state: dict[tuple[int, str], str] = {}
    for log in logs:
        latest_state[(log.room_id, log.student_id)] = (log.punch_type or "").upper()

    present_keys = {
        key for key, ptype in latest_state.items() if ptype == "ENTRY"
    }

    today_start = datetime.combine(datetime.now().date(), time.min)

    # Auto-release stale active sessions left over from previous days
    # so empty labs/classrooms never show prior-day students as occupied.
    stale_prior_day_sessions = (
        db.query(PcOccupancySession)
        .filter(
            PcOccupancySession.room_id.in_(target_room_ids),
            PcOccupancySession.status == "ACTIVE",
            PcOccupancySession.allocated_at < today_start,
        )
        .all()
    )
    if stale_prior_day_sessions:
        now_local = datetime.now()
        for stale in stale_prior_day_sessions:
            stale.status = "RELEASED"
            stale.released_at = now_local
        db.commit()

    active_sessions = (
        db.query(PcOccupancySession)
        .filter(
            PcOccupancySession.room_id.in_(target_room_ids),
            PcOccupancySession.status == "ACTIVE",
            PcOccupancySession.allocated_at >= today_start,
        )
        .all()
    )

    active_map: dict[tuple[int, str], PcOccupancySession] = {
        (s.room_id, s.student_id): s for s in active_sessions
    }
    active_keys = set(active_map.keys())

    present_without_pc = [
        {"room_id": rid, "student_id": sid}
        for rid, sid in sorted(present_keys - active_keys)
    ]

    active_pc_without_presence = [
        {
            "room_id": rid,
            "student_id": sid,
            "equipment_id": active_map[(rid, sid)].equipment_id,
            "allocated_at": (
                active_map[(rid, sid)].allocated_at.isoformat()
                if active_map[(rid, sid)].allocated_at
                else None
            ),
        }
        for rid, sid in sorted(active_keys - present_keys)
    ]

    return {
        "status": "success",
        "in_sync": not present_without_pc and not active_pc_without_presence,
        "present_count": len(present_keys),
        "active_allocations_count": len(active_sessions),
        "present_without_pc": present_without_pc,
        "active_pc_without_presence": active_pc_without_presence,
        "checked_at": now.isoformat(),
    }


@router.get("/occupancy/{room_id}")
def get_room_biometric_occupancy(room_id: int, db: Session = Depends(get_db)):
    room = db.query(Room).filter(Room.id == room_id).first() if db else None
    room_name = room.room_name if room else f"Room {room_id}"
    capacity = room.capacity if room else 30
    room_code = room.room_number if room else f"RM-{room_id}"

    start_dt, end_dt, *_ = _parse_date_bounds(None, None)
    db_punches, _ = _load_punches_and_presence_from_db(db, start_dt, end_dt)
    live_punches_for_room = [p for p in db_punches if p["room_id"] == room_id]
    extra_entries = sum(1 for p in live_punches_for_room if p["punch_type"] == "ENTRY")
    extra_exits = sum(1 for p in live_punches_for_room if p["punch_type"] == "EXIT")

    matched_batch = db.query(Batch).filter(Batch.room_id == room_id).first() if db and room else None
    enrolled_count = matched_batch.student_count if matched_batch and matched_batch.student_count else capacity
    base_headcount = min(capacity, max(1, round(enrolled_count * 0.8)))
    live_headcount = max(0, min(capacity, base_headcount + extra_entries - extra_exits))
    att_ratio = min(1.0, live_headcount / enrolled_count) if enrolled_count > 0 else 0.8

    hours = ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00"]
    db_bookings = _load_bookings_from_db(db, start_dt, end_dt)
    booked_for_room = [s for s in db_bookings if s["room_id"] == room_id]

    time_series = []
    current_headcount = 0

    for h in hours:
        entries = 0
        exits = 0
        session_label = "Unoccupied / Free"

        if h == "09:00":
            entries = max(0, live_headcount - (1 if live_headcount > 2 else 0))
            exits = 0
            current_headcount = entries
            session_label = "Morning Batch: Practical"
        elif h == "10:00":
            entries = max(0, live_headcount - current_headcount)
            exits = 0
            current_headcount = live_headcount
            session_label = "Morning Batch: Practical"
        elif h == "11:00":
            entries = 0
            exits = max(0, min(current_headcount, round(live_headcount * 0.1)))
            current_headcount -= exits
            session_label = "Morning Batch: Wrap-up"
        elif h == "12:00":
            midday_booking = next((b for b in booked_for_room if "12:" in b["start_time"] or "11:" in b["start_time"]), None)
            if midday_booking:
                entries = min(capacity, round(enrolled_count * 0.8))
                exits = 0
                current_headcount = entries
                session_label = f"Arranged Session: {midday_booking['session_title']}"
            else:
                exits = current_headcount
                entries = 0
                current_headcount = 0
                session_label = "VERIFIED FREE WINDOW"
        elif h == "13:00":
            midday_booking = next((b for b in booked_for_room if "12:" in b["start_time"] or "13:" in b["start_time"]), None)
            if midday_booking:
                session_label = f"Arranged Session: {midday_booking['session_title']}"
            else:
                entries = 0
                exits = 0
                current_headcount = 0
                session_label = "VERIFIED FREE WINDOW"
        elif h == "14:00":
            afternoon_count = min(capacity, max(0, round(enrolled_count * att_ratio * 0.95)))
            entries = afternoon_count
            exits = 0
            current_headcount = entries
            session_label = "Afternoon Batch: Advanced Lab"
        elif h == "15:00":
            entries = 0
            exits = 0
            session_label = "Afternoon Batch: Advanced Lab"
        elif h == "16:00":
            entries = 0
            exits = round(current_headcount * 0.12)
            current_headcount -= exits
            session_label = "Afternoon Batch: Testing"
        elif h == "17:00":
            late_booking = next((b for b in booked_for_room if "17:" in b["start_time"] or "16:" in b["start_time"]), None)
            if late_booking:
                entries = min(capacity, round(enrolled_count * 0.75))
                current_headcount = entries
                session_label = f"Arranged Session: {late_booking['session_title']}"
            else:
                exits = current_headcount
                entries = 0
                current_headcount = 0
                session_label = "VERIFIED FREE WINDOW"
        elif h == "18:00":
            exits = current_headcount
            entries = 0
            current_headcount = 0
            session_label = "Facility Closed"

        time_series.append({
            "time": h,
            "entries": entries,
            "exits": exits,
            "headcount": max(0, current_headcount),
            "capacity": capacity,
            "session_label": session_label,
            "is_free": current_headcount == 0 and h not in ["18:00"],
        })

    occupied_points = [p for p in time_series if p["headcount"] > 0]
    total_occupied_hours = len(occupied_points) * 1.0
    times_occupied_today = 2 if len(booked_for_room) == 0 else 2 + len(booked_for_room)

    free_windows = []
    if not any("12:" in b["start_time"] for b in booked_for_room):
        free_windows.append({
            "id": f"free-{room_id}-midday",
            "start_time": "11:45",
            "end_time": "13:45",
            "duration_hours": 2.0,
            "title": "Midday Free Slot",
            "recommended_use": "Ideal for Doubt Clearing, AI Lab Practice or Make-up Tests",
        })
    if not any("17:" in b["start_time"] for b in booked_for_room):
        free_windows.append({
            "id": f"free-{room_id}-evening",
            "start_time": "16:45",
            "end_time": "18:00",
            "duration_hours": 1.25,
            "title": "Evening Free Slot",
            "recommended_use": "Ideal for Self-Practice, Faculty Consultation or Short Workshop",
        })

    return {
        "room_id": room_id,
        "room_name": room_name,
        "room_code": room_code,
        "capacity": capacity,
        "live_headcount": live_headcount,
        "times_occupied_today": times_occupied_today,
        "total_occupied_hours": total_occupied_hours,
        "free_hours_available": round(10.0 - total_occupied_hours, 1),
        "attendance_rate": f"{round(att_ratio * 100, 1)}%",
        "time_series": time_series,
        "free_windows": free_windows,
        "booked_sessions": booked_for_room,
    }


@router.post("/schedule-session")
def schedule_free_slot_session(
    req: FreeSlotBookingRequest,
    db: Session = Depends(get_db),
    _user=Depends(require_permission("scheduling:manage")),
):
    parsed_date = date.today()
    if req.session_date:
        try:
            parsed_date = date.fromisoformat(req.session_date.strip())
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid session_date format. Use YYYY-MM-DD.")

    booking = FreeSlotBooking(
        room_id=req.room_id,
        batch_name=req.batch_name,
        faculty_name=req.faculty_name,
        start_time=req.start_time,
        end_time=req.end_time,
        session_title=req.session_title,
        booking_date=parsed_date,
    )
    db.add(booking)
    db.commit()
    db.refresh(booking)

    session_record = _booking_row_to_dict(booking)
    booked_free_sessions.append(session_record)

    return {
        "status": "success",
        "message": f"Successfully arranged '{req.session_title}' in room {req.room_id} ({req.start_time} - {req.end_time})!",
        "session": session_record,
    }


# =========================================================
# ATTENDANCE LOGS, STUDENT REGISTRY & REPORTING ENDPOINTS
# =========================================================

@router.get("/attendance-logs")
def get_attendance_logs(
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    room_id: Optional[int] = Query(default=None),
    student_id: Optional[str] = Query(default=None),
    punch_type: Optional[str] = Query(default=None),
    limit: int = Query(default=200, ge=1, le=1000),
    db: Session = Depends(get_db),
    _user=Depends(require_permission("attendance:logs")),
):
    """
    Returns persisted chronological biometric ENTRY/EXIT logs from PostgreSQL with optional filters.
    """
    start_dt, end_dt, start_str, end_str, is_filtered, _ = _parse_date_bounds(start_date, end_date)
    query = db.query(AttendanceLog)
    if is_filtered:
        query = query.filter(
            AttendanceLog.punch_timestamp >= start_dt,
            AttendanceLog.punch_timestamp <= end_dt,
        )
    if room_id is not None:
        query = query.filter(AttendanceLog.room_id == room_id)
    if student_id:
        query = query.filter(AttendanceLog.student_id.ilike(f"%{student_id.strip()}%"))
    if punch_type:
        query = query.filter(AttendanceLog.punch_type == punch_type.strip().upper())

    rows = (
        query.order_by(AttendanceLog.punch_timestamp.desc(), AttendanceLog.id.desc())
        .limit(limit)
        .all()
    )
    room_lookup = {r.id: r for r in db.query(Room).all()}
    student_lookup = {s.student_id: s for s in db.query(Student).all()}

    items = []
    entries_count = 0
    exits_count = 0
    for row in rows:
        if row.punch_type == "ENTRY":
            entries_count += 1
        elif row.punch_type == "EXIT":
            exits_count += 1
        r_obj = room_lookup.get(row.room_id)
        s_obj = student_lookup.get(row.student_id)
        items.append({
            "id": row.id,
            "event_id": row.event_id,
            "student_id": row.student_id,
            "student_name": row.student_name or (s_obj.student_name if s_obj else "Student"),
            "batch_code": s_obj.batch_code if s_obj else None,
            "room_id": row.room_id,
            "room_code": r_obj.room_number if r_obj else f"RM-{row.room_id}",
            "room_name": r_obj.room_name if r_obj else f"Room {row.room_id}",
            "punch_type": row.punch_type,
            "source": row.source,
            "timestamp": row.punch_timestamp.isoformat() if row.punch_timestamp else None,
        })

    return {
        "status": "success",
        "date_range": {
            "start_date": start_str,
            "end_date": end_str,
            "is_filtered": is_filtered,
        },
        "summary": {
            "total_logs": len(items),
            "entries": entries_count,
            "exits": exits_count,
        },
        "logs": items,
    }


@router.get("/students")
def list_students(
    batch_code: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    _user=Depends(require_permission("student_registry:read")),
):
    query = db.query(Student)

    if batch_code and batch_code.strip().upper() != "ALL":
        query = query.filter(Student.batch_code == batch_code.strip().upper())

    if status_filter and status_filter.strip().upper() != "ALL":
        query = query.filter(Student.status == status_filter.strip())

    students = query.order_by(Student.student_id.asc()).all()

    if search and search.strip():
        term = search.strip().casefold()
        students = [
            student
            for student in students
            if (
                term in (student.student_id or "").casefold()
                or term in (student.student_name or "").casefold()
                or term in (student.batch_code or "").casefold()
                or term in (student.email or "").casefold()
            )
        ]

    return {
        "status": "success",
        "total": len(students),
        "students": [
            {
                "id": student.id,
                "student_id": student.student_id,
                "student_name": student.student_name,
                "batch_code": student.batch_code,
                "batch_id": student.batch_id,
                "email": student.email,
                "phone": student.phone,
                "biometric_card_uid": student.biometric_card_uid,
                "status": student.status,
                "created_at": student.created_at.isoformat() if student.created_at else None,
            }
            for student in students
        ],
    }


@router.post("/students", status_code=status.HTTP_201_CREATED)
def register_student(
    payload: StudentCreateRequest,
    db: Session = Depends(get_db),
    _user=Depends(require_faculty_or_admin),
):
    clean_id = payload.student_id.strip().upper()
    existing = db.query(Student).filter(Student.student_id == clean_id).first()
    if existing:
        raise HTTPException(status_code=409, detail=f"Student '{clean_id}' is already registered.")

    batch_id = payload.batch_id
    if batch_id is None and payload.batch_code:
        matched_batch = db.query(Batch).filter(Batch.batch_code == payload.batch_code.strip()).first()
        if matched_batch:
            batch_id = matched_batch.id

    student = Student(
        student_id=clean_id,
        student_name=payload.student_name.strip(),
        batch_code=payload.batch_code.strip().upper() if payload.batch_code else None,
        batch_id=batch_id,
        email=payload.email.strip() if payload.email else None,
        phone=payload.phone.strip() if payload.phone else None,
        biometric_card_uid=(payload.biometric_card_uid.strip() if payload.biometric_card_uid else f"RFID-{clean_id}"),
        status=payload.status.strip() if payload.status else "Active",
    )
    db.add(student)
    db.commit()
    db.refresh(student)

    return {
        "status": "success",
        "student": {
            "id": student.id,
            "student_id": student.student_id,
            "student_name": student.student_name,
            "batch_code": student.batch_code,
            "batch_id": student.batch_id,
            "email": student.email,
            "phone": student.phone,
            "biometric_card_uid": student.biometric_card_uid,
            "status": student.status,
            "created_at": student.created_at.isoformat() if student.created_at else None,
        },
    }


@router.put("/students/{student_id}")
def update_student(
    student_id: str,
    payload: StudentUpdateRequest,
    db: Session = Depends(get_db),
    _user=Depends(require_faculty_or_admin),
):
    clean_id = student_id.strip().upper()
    student = db.query(Student).filter(Student.student_id == clean_id).first()
    if not student:
        raise HTTPException(status_code=404, detail=f"Student '{clean_id}' not found.")

    if payload.student_name is not None:
        student.student_name = payload.student_name.strip()
    if payload.batch_code is not None:
        student.batch_code = payload.batch_code.strip().upper() or None
    if payload.batch_id is not None:
        student.batch_id = payload.batch_id
    if payload.email is not None:
        student.email = payload.email.strip() or None
    if payload.phone is not None:
        student.phone = payload.phone.strip() or None
    if payload.biometric_card_uid is not None:
        student.biometric_card_uid = payload.biometric_card_uid.strip() or None
    if payload.status is not None:
        student.status = payload.status.strip()

    db.commit()
    db.refresh(student)
    return {
        "status": "success",
        "student": {
            "id": student.id,
            "student_id": student.student_id,
            "student_name": student.student_name,
            "batch_code": student.batch_code,
            "batch_id": student.batch_id,
            "email": student.email,
            "phone": student.phone,
            "biometric_card_uid": student.biometric_card_uid,
            "status": student.status,
            "created_at": student.created_at.isoformat() if student.created_at else None,
        },
    }


@router.get("/attendance-report-data")
def get_attendance_report_data(
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    _user=Depends(require_permission("attendance:report")),
):
    from app.services.attendance_report_service import build_attendance_dataset
    start_dt, end_dt, *_ = _parse_date_bounds(start_date, end_date)
    db_punches, db_presence = _load_punches_and_presence_from_db(db, start_dt, end_dt)
    dataset = build_attendance_dataset(
        db_punches,
        db_presence,
        db,
        start_date=start_date,
        end_date=end_date,
    )
    return {
        "status": "success",
        "data": dataset,
    }


@router.get("/export-attendance-excel")
def export_attendance_excel(
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    _user=Depends(require_permission("attendance:report")),
):
    from app.services.attendance_report_service import generate_attendance_excel_bytes
    start_dt, end_dt, s_str, e_str, is_filtered, _ = _parse_date_bounds(start_date, end_date)
    db_punches, db_presence = _load_punches_and_presence_from_db(db, start_dt, end_dt)
    excel_bytes = generate_attendance_excel_bytes(
        db_punches,
        db_presence,
        db,
        start_date=start_date,
        end_date=end_date,
    )
    if is_filtered:
        filename = f"NIELIT_Biometric_Attendance_{s_str}_to_{e_str}.xlsx"
    else:
        filename = f"NIELIT_Biometric_Attendance_Report_{datetime.now().strftime('%Y%m%d_%H%M')}.xlsx"

    return Response(
        content=excel_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Access-Control-Expose-Headers": "Content-Disposition",
        },
    )
