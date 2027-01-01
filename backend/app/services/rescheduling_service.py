import hashlib
import json

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.models.database_models import (
    Schedule,
    Batch,
    Course,
    Room,
    Faculty,
)


INDIA_TZ = ZoneInfo("Asia/Kolkata")
CANCELLED_STATUSES = {"cancelled", "canceled"}
PENDING_STATUSES = {"scheduled"}
MAX_SEARCH_DAYS = 730


def get_india_today() -> date:
    return datetime.now(INDIA_TZ).date()


def time_overlaps(start_a: time, end_a: time,
                  start_b: time, end_b: time) -> bool:
    return start_a < end_b and start_b < end_a


def is_cancelled(schedule: Schedule) -> bool:
    return str(schedule.status or "").strip().lower() in CANCELLED_STATUSES


def resource_status_problem(room: Room, faculty: Faculty):
    room_status = str(room.status or "").strip().lower()
    faculty_status = str(
        faculty.availability_status or ""
    ).strip().lower()

    problems = []

    if room_status != "active":
        problems.append(
            f"Room {room.id} is not Active (status: {room.status})."
        )

    if faculty_status != "available":
        problems.append(
            f"Faculty {faculty.id} is not Available "
            f"(status: {faculty.availability_status})."
        )

    return problems


def next_matching_weekday(original_date: date, today: date) -> date:
    days_ahead = (original_date.weekday() - today.weekday()) % 7

    # Rescheduling must always use a future date, never today.
    if days_ahead == 0:
        days_ahead = 7

    return today + timedelta(days=days_ahead)


def build_rescheduling_preview(
    db: Session,
    today: date | None = None,
) -> dict:
    """
    Build a read-only preview of overdue Scheduled sessions.

    Preserves:
    - Batch, room and faculty
    - Original weekday
    - Original start/end times
    - Training hours and status

    Excludes weekends and checks room, faculty and batch conflicts.
    Does not modify database records.
    """

    today = today or get_india_today()

    overdue = (
        db.query(Schedule)
        .filter(Schedule.schedule_date < today)
        .order_by(
            Schedule.schedule_date,
            Schedule.start_time,
            Schedule.id,
        )
        .all()
    )

    pending = [
        row for row in overdue
        if str(row.status or "").strip().lower() in PENDING_STATUSES
    ]

    moving_ids = {row.id for row in pending}

    batches = {
        item.id: item
        for item in db.query(Batch).all()
    }

    courses = {
        item.id: item
        for item in db.query(Course).all()
    }

    rooms = {
        item.id: item
        for item in db.query(Room).all()
    }

    faculty_members = {
        item.id: item
        for item in db.query(Faculty).all()
    }

    # Existing future bookings are treated as unavailable slots.
    existing_bookings = [
        {
            "id": row.id,
            "batch_id": row.batch_id,
            "room_id": row.room_id,
            "faculty_id": row.faculty_id,
            "schedule_date": row.schedule_date,
            "start_time": row.start_time,
            "end_time": row.end_time,
            "status": row.status,
        }
        for row in db.query(Schedule).all()
        if row.id not in moving_ids
        and row.schedule_date >= today
        and not is_cancelled(row)
    ]

    # Proposed sessions are added here as they are successfully placed.
    proposed_bookings = []

    results = []
    blockers = []

    for schedule in pending:
        batch = batches.get(schedule.batch_id)
        room = rooms.get(schedule.room_id)
        faculty = faculty_members.get(schedule.faculty_id)

        row_problems = []

        if batch is None:
            row_problems.append("Associated batch was not found.")

        if room is None:
            row_problems.append("Assigned room was not found.")

        if faculty is None:
            row_problems.append("Assigned faculty was not found.")

        if row_problems:
            blockers.extend(
                {
                    "schedule_id": schedule.id,
                    "reason": problem,
                }
                for problem in row_problems
            )
            results.append({
                "schedule_id": schedule.id,
                "old_date": schedule.schedule_date.isoformat(),
                "new_date": None,
                "batch_id": schedule.batch_id,
                "status": "Blocked",
                "blockers": row_problems,
            })
            continue

        row_problems.extend(resource_status_problem(room, faculty))

        if batch.student_count > room.capacity:
            row_problems.append(
                f"Batch has {batch.student_count} students, "
                f"but room capacity is {room.capacity}."
            )

        if row_problems:
            blockers.extend(
                {
                    "schedule_id": schedule.id,
                    "reason": problem,
                }
                for problem in row_problems
            )
            results.append({
                "schedule_id": schedule.id,
                "old_date": schedule.schedule_date.isoformat(),
                "new_date": None,
                "batch_id": batch.id,
                "batch_code": batch.batch_code,
                "status": "Blocked",
                "blockers": row_problems,
            })
            continue

        # Start from the next occurrence of the original weekday.
        candidate = next_matching_weekday(
            schedule.schedule_date,
            today,
        )

        if batch.start_date and candidate < batch.start_date:
            candidate = next_matching_weekday(
                schedule.schedule_date,
                batch.start_date - timedelta(days=1),
            )

        selected_date = None
        last_conflicts = []

        for _ in range(MAX_SEARCH_DAYS // 7 + 1):
            if candidate.weekday() >= 5:
                candidate += timedelta(days=7)
                continue

            conflicts = []

            for booked in existing_bookings + proposed_bookings:
                if booked["schedule_date"] != candidate:
                    continue

                if not time_overlaps(
                    schedule.start_time,
                    schedule.end_time,
                    booked["start_time"],
                    booked["end_time"],
                ):
                    continue

                if booked["room_id"] == schedule.room_id:
                    conflicts.append(
                        f"Room conflict with schedule {booked['id']}."
                    )

                if booked["faculty_id"] == schedule.faculty_id:
                    conflicts.append(
                        f"Faculty conflict with schedule {booked['id']}."
                    )

                if booked["batch_id"] == schedule.batch_id:
                    conflicts.append(
                        f"Batch time conflict with schedule {booked['id']}."
                    )

            if not conflicts:
                selected_date = candidate
                break

            last_conflicts = conflicts
            candidate += timedelta(days=7)

        if selected_date is None:
            row_problems.append(
                "No conflict-free weekday found within the search limit."
            )
            row_problems.extend(last_conflicts)

            blockers.extend(
                {
                    "schedule_id": schedule.id,
                    "reason": problem,
                }
                for problem in row_problems
            )

            results.append({
                "schedule_id": schedule.id,
                "old_date": schedule.schedule_date.isoformat(),
                "new_date": None,
                "batch_id": batch.id,
                "batch_code": batch.batch_code,
                "status": "Blocked",
                "blockers": row_problems,
            })
            continue

        proposed = {
            "id": schedule.id,
            "batch_id": schedule.batch_id,
            "room_id": schedule.room_id,
            "faculty_id": schedule.faculty_id,
            "schedule_date": selected_date,
            "start_time": schedule.start_time,
            "end_time": schedule.end_time,
            "status": schedule.status,
        }

        proposed_bookings.append(proposed)

        course = courses.get(batch.course_id)

        results.append({
            "schedule_id": schedule.id,
            "batch_id": batch.id,
            "batch_code": batch.batch_code,
            "course_id": batch.course_id,
            "course_name": course.course_name if course else None,
            "room_id": room.id,
            "room_name": room.room_name,
            "faculty_id": faculty.id,
            "old_date": schedule.schedule_date.isoformat(),
            "new_date": selected_date.isoformat(),
            "weekday": selected_date.strftime("%A"),
            "start_time": schedule.start_time.isoformat(),
            "end_time": schedule.end_time.isoformat(),
            "training_hours": (
                float(schedule.training_hours)
                if schedule.training_hours is not None
                else None
            ),
            "status": "Ready",
            "blockers": [],
        })

    # Calculate proposed batch end dates without changing Batch records.
    batch_end_dates = {}

    for batch_id, batch in batches.items():
        moved_dates = [
            item["schedule_date"]
            for item in proposed_bookings
            if item["batch_id"] == batch_id
        ]

        if not moved_dates:
            continue

        latest_date = max(moved_dates)
        proposed_end = max(
            value for value in (batch.end_date, latest_date)
            if value is not None
        ) if batch.end_date else latest_date

        batch_end_dates[str(batch_id)] = {
            "batch_code": batch.batch_code,
            "current_end_date": (
                batch.end_date.isoformat()
                if batch.end_date else None
            ),
            "proposed_end_date": proposed_end.isoformat(),
            "will_extend": (
                batch.end_date is None
                or proposed_end > batch.end_date
            ),
        }

    ready_count = sum(
        1 for item in results if item["status"] == "Ready"
    )

    blocked_count = sum(
        1 for item in results if item["status"] == "Blocked"
    )

    fingerprint_data = {
        "today": today.isoformat(),

        "sessions": [
            {
                "id": row.id,
                "batch_id": row.batch_id,
                "room_id": row.room_id,
                "faculty_id": row.faculty_id,
                "date": row.schedule_date.isoformat(),
                "start": row.start_time.isoformat(),
                "end": row.end_time.isoformat(),
                "hours": (
                    str(row.training_hours)
                    if row.training_hours is not None
                    else None
                ),
                "status": row.status,
            }
            for row in pending
        ],

        "existing_bookings": [
            {
                "id": row["id"],
                "batch_id": row["batch_id"],
                "room_id": row["room_id"],
                "faculty_id": row["faculty_id"],
                "date": row["schedule_date"].isoformat(),
                "start": row["start_time"].isoformat(),
                "end": row["end_time"].isoformat(),
                "status": row["status"],
            }
            for row in sorted(
                existing_bookings,
                key=lambda item: item["id"],
            )
        ],

        "resources": {
            "rooms": {
                str(room_id): {
                    "status": rooms[room_id].status,
                    "capacity": rooms[room_id].capacity,
                }
                for room_id in sorted({
                    row.room_id for row in pending
                })
                if room_id in rooms
            },
            "faculty": {
                str(faculty_id): {
                    "availability_status": (
                        faculty_members[faculty_id].availability_status
                    ),
                }
                for faculty_id in sorted({
                    row.faculty_id for row in pending
                })
                if faculty_id in faculty_members
            },
        },

        "batches": {
            str(batch_id): {
                "start_date": (
                    batches[batch_id].start_date.isoformat()
                    if batches[batch_id].start_date else None
                ),
                "end_date": (
                    batches[batch_id].end_date.isoformat()
                    if batches[batch_id].end_date else None
                ),
                "student_count": batches[batch_id].student_count,
            }
            for batch_id in sorted({
                row.batch_id for row in pending
            })
            if batch_id in batches
        },

        "proposed_sessions": [
            {
                "id": item["schedule_id"],
                "new_date": item.get("new_date"),
                "status": item["status"],
            }
            for item in results
        ],

        "batch_end_dates": batch_end_dates,
    }

    fingerprint = hashlib.sha256(
        json.dumps(
            fingerprint_data,
            sort_keys=True,
        ).encode("utf-8")
    ).hexdigest()

    return {
        "generated_at": datetime.now(INDIA_TZ).isoformat(),
        "system_date": today.isoformat(),
        "timezone": "Asia/Kolkata",
        "total_overdue_pending": len(pending),
        "ready_count": ready_count,
        "blocked_count": blocked_count,
        "can_apply": (
            len(pending) > 0
            and ready_count == len(pending)
            and blocked_count == 0
        ),
        "weekend_exclusion": True,
        "holiday_exclusion": False,
        "holiday_note": (
            "No holiday calendar is configured; only Saturday "
            "and Sunday are excluded."
        ),
        "sessions": results,
        "batch_end_dates": batch_end_dates,
        "blockers": blockers,
        "preview_fingerprint": fingerprint,
    }
