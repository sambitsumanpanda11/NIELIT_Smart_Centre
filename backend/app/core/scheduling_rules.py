"""
Shared scheduling guardrails used by BOTH `schedules.py` (Add/Edit Schedule Slot)
and What-If Batch Expansion Preview / Apply / Undo.

Includes:
- One PostgreSQL transaction-scoped advisory lock (`pg_advisory_xact_lock`) so two
  concurrent saves can never create a room, faculty, or batch clash.
- Explicit `required_lab_type` -> `room_type` matching (never guesses).
- India time (`Asia/Kolkata`) helpers for past-date checks and undo cutoff.
- Working-day / holiday / daily window parsing helpers.
"""

from datetime import date, datetime, time
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

IST = ZoneInfo("Asia/Kolkata")

# Single shared advisory lock key (int64) used by BOTH Add/Edit Schedule and Batch Expansion Apply.
SCHEDULE_WRITE_LOCK_KEY = 4815162342

# Explicit, exact mapping from courses.required_lab_type (lowercase) -> allowed rooms.room_type values.
# Unlisted values are NEVER guessed — they block with a clear explanation.
REQUIRED_LAB_TYPE_MAPPING: dict[str, tuple[str, ...]] = {
    "classroom": ("Classroom",),
    "computer lab": ("Computer Lab",),
    "iot lab": ("IoT Lab",),
    "lab": ("Lab",),
}

UNAVAILABLE_FACULTY_STATUSES = {
    "unavailable",
    "on leave",
    "leave",
    "inactive",
    "busy",
    "suspended",
}


def now_ist() -> datetime:
    return datetime.now(IST)


def acquire_schedule_lock(db: Session) -> None:
    """
    Acquire a transaction-scoped PostgreSQL advisory lock.
    Automatically released on COMMIT or ROLLBACK.
    """
    dialect = db.bind.dialect.name if db.bind is not None else ""
    if dialect == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": SCHEDULE_WRITE_LOCK_KEY})


def is_cancelled_status(status: str | None) -> bool:
    return (status or "Scheduled").strip().lower() in {"cancelled", "canceled"}


def is_completed_status(status: str | None) -> bool:
    return (status or "").strip().lower() == "completed"


def is_faculty_available(faculty) -> bool:
    st = (getattr(faculty, "availability_status", None) or "").strip().lower()
    if not st:
        return True
    return st not in UNAVAILABLE_FACULTY_STATUSES


def parse_working_days(raw: str | list[int] | None) -> list[int]:
    if isinstance(raw, list):
        days = sorted({int(d) for d in raw if 0 <= int(d) <= 6})
    else:
        parts = [p.strip() for p in str(raw or "").split(",") if p.strip()]
        days = sorted({int(p) for p in parts if p.isdigit() and 0 <= int(p) <= 6})
    if not days:
        raise HTTPException(
            status_code=400,
            detail="working_days must include at least one valid day (0=Mon .. 6=Sun).",
        )
    return days


def parse_holidays(raw: str | list[str] | None) -> set[date]:
    if isinstance(raw, list):
        parts = [str(p).strip() for p in raw if str(p).strip()]
    else:
        parts = [p.strip() for p in str(raw or "").split(",") if p.strip()]
    result: set[date] = set()
    for p in parts:
        try:
            result.add(date.fromisoformat(p))
        except ValueError:
            raise HTTPException(status_code=400, detail=f"Invalid holiday date '{p}'. Use YYYY-MM-DD.")
    return result


def parse_hhmm(raw: str, field_name: str) -> time:
    try:
        return time.fromisoformat((raw or "").strip())
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid {field_name} '{raw}'. Use HH:MM (24-hour format).",
        )


def time_to_seconds(t: time) -> int:
    return t.hour * 3600 + t.minute * 60 + t.second


def seconds_to_time(secs: int) -> time:
    return time(hour=secs // 3600, minute=(secs % 3600) // 60, second=secs % 60)


def resolve_required_room_types(
    course_required_lab_type: str | None,
    requested_room_type: str | None,
    available_teaching_room_types: set[str],
) -> dict:
    """
    Explicitly map courses.required_lab_type -> rooms.room_type values without guessing.
    Raises HTTP 400 with a clear explanation if the required type cannot be matched.
    """
    course_req = (course_required_lab_type or "").strip()
    explicit_req = (requested_room_type or "").strip()
    target_label = course_req or explicit_req

    if not target_label or target_label.lower() == "any teaching":
        if course_req:
            target_label = course_req
        else:
            sorted_types = sorted(available_teaching_room_types)
            return {
                "source": "requested_room_type" if explicit_req else "default",
                "required_lab_type": course_req or None,
                "requested_room_type": explicit_req or None,
                "matched_room_types": sorted_types,
                "mapping_explanation": f"Any teaching room ({', '.join(sorted_types)})",
            }

    norm = target_label.lower()
    mapped = REQUIRED_LAB_TYPE_MAPPING.get(norm)
    if mapped is None:
        avail_str = ", ".join(sorted(available_teaching_room_types)) or "none"
        raise HTTPException(
            status_code=400,
            detail=(
                f"Cannot match required_lab_type '{target_label}' to any room_type without guessing. "
                f"Supported explicit mappings: {', '.join(k for k in sorted(REQUIRED_LAB_TYPE_MAPPING))}. "
                f"Available teaching room_type values in database: {avail_str}."
            ),
        )

    matched = [rt for rt in mapped if rt in available_teaching_room_types]
    if not matched:
        avail_str = ", ".join(sorted(available_teaching_room_types)) or "none"
        raise HTTPException(
            status_code=400,
            detail=(
                f"required_lab_type '{target_label}' maps to room_type {list(mapped)}, "
                f"but no active teaching room in the database has that room_type. "
                f"Available teaching room_type values: {avail_str}."
            ),
        )

    # If the admin also specified a narrower requested_room_type, require it to agree.
    if course_req and explicit_req and explicit_req.lower() not in {"any teaching", course_req.lower()}:
        req_mapped = REQUIRED_LAB_TYPE_MAPPING.get(explicit_req.lower())
        if req_mapped is None or not set(req_mapped).intersection(matched):
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Selected room type '{explicit_req}' does not match the course's "
                    f"required_lab_type '{course_req}' (maps to {matched})."
                ),
            )

    return {
        "source": "course.required_lab_type" if course_req else "requested_room_type",
        "required_lab_type": course_req or None,
        "requested_room_type": explicit_req or None,
        "matched_room_types": matched,
        "mapping_explanation": f"{target_label} → {', '.join(matched)} (exact explicit match)",
    }
