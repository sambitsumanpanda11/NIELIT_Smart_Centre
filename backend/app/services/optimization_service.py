
from datetime import datetime, timedelta

from ortools.sat.python import cp_model

from app.models.database_models import (
    Room,
    Batch,
    Faculty,
    Schedule,
)


INACTIVE_STATUSES = {
    "inactive",
    "unavailable",
    "disabled",
    "maintenance",
    "closed",
    "cancelled",
    "canceled",
    "on leave",
    "on_leave",
}


def to_minutes(value):
    """Convert a Python time value into minutes after midnight."""
    return value.hour * 60 + value.minute


def from_minutes(value):
    """Convert minutes after midnight into HH:MM."""
    return (
        f"{value // 60:02d}:"
        f"{value % 60:02d}"
    )


def overlaps(start_a, end_a, start_b, end_b):
    """Check whether two time intervals overlap."""
    return start_a < end_b and start_b < end_a


def is_active(status):
    """Treat missing status as active unless explicitly disabled."""
    if status is None:
        return True

    return str(status).strip().lower() not in INACTIVE_STATUSES


def optimize_room_schedule(
    db,
    schedule_date,
    requested_sessions,
    preferred_start,
    preferred_end,
    slot_minutes=30,
    time_limit=10,
):
    """
    Generate optimised room and time-slot recommendations.

    This function does not save schedules to PostgreSQL.
    """

    # -------------------------------------------------
    # 1. VALIDATE TIME WINDOW
    # -------------------------------------------------

    window_start = to_minutes(preferred_start)
    window_end = to_minutes(preferred_end)

    if window_end <= window_start:
        raise ValueError(
            "Preferred end time must be after start time."
        )

    if slot_minutes <= 0:
        raise ValueError("Slot duration must be positive.")

    if not requested_sessions:
        raise ValueError("At least one session is required.")

    # -------------------------------------------------
    # 2. LOAD ACTIVE TEACHING ROOMS
    # -------------------------------------------------
    from app.core.room_classification import is_teaching_room

    rooms = db.query(Room).all()

    rooms = [
        room for room in rooms
        if is_active(room.status) and is_teaching_room(room.room_type)
    ]

    if not rooms:
        raise ValueError(
            "No active rooms are available."
        )

    # -------------------------------------------------
    # 3. VALIDATE BATCHES AND FACULTY
    # -------------------------------------------------

    session_data = []

    for index, item in enumerate(requested_sessions):

        batch = (
            db.query(Batch)
            .filter(Batch.id == item.batch_id)
            .first()
        )

        if batch is None:
            raise LookupError(
                f"Batch ID {item.batch_id} not found."
            )

        if not is_active(batch.status):
            raise ValueError(
                f"Batch ID {item.batch_id} is inactive."
            )

        faculty = (
            db.query(Faculty)
            .filter(Faculty.id == item.faculty_id)
            .first()
        )

        if faculty is None:
            raise LookupError(
                f"Faculty ID {item.faculty_id} not found."
            )

        if not is_active(faculty.availability_status):
            raise ValueError(
                f"Faculty ID {item.faculty_id} is unavailable."
            )

        duration_minutes = round(
            item.duration_hours * 60
        )

        if duration_minutes <= 0:
            raise ValueError(
                "Session duration must be positive."
            )

        if abs(
            duration_minutes - item.duration_hours * 60
        ) > 0.001:
            raise ValueError(
                "Session duration must be representable in minutes."
            )

        if duration_minutes > window_end - window_start:
            raise ValueError(
                f"Session {index + 1} is longer than the available time window."
            )

        session_data.append({
            "index": index,
            "batch_id": batch.id,
            "faculty_id": faculty.id,
            "batch_size": batch.student_count,
            "duration": duration_minutes,
            "session_name": (
                getattr(item, "session_name", None)
                or f"Session {index + 1}"
            ),
        })

    # -------------------------------------------------
    # 4. LOAD EXISTING SCHEDULES FOR SELECTED DATE
    # -------------------------------------------------

    existing_schedules = (
        db.query(Schedule)
        .filter(
            Schedule.schedule_date == schedule_date
        )
        .all()
    )

    # Cancelled schedules should not block a slot.
    existing_schedules = [
        schedule
        for schedule in existing_schedules
        if is_active(schedule.status)
    ]

    # -------------------------------------------------
    # 5. GENERATE FEASIBLE CANDIDATES
    # -------------------------------------------------

    candidates = []

    for session in session_data:

        session_index = session["index"]

        for room in rooms:

            # Room must have enough capacity.
            if room.capacity < session["batch_size"]:
                continue

            for start in range(
                window_start,
                window_end - session["duration"] + 1,
                slot_minutes,
            ):

                end = start + session["duration"]

                conflict_found = False

                # Check against existing database schedules.
                for existing in existing_schedules:

                    existing_start = to_minutes(
                        existing.start_time
                    )

                    existing_end = to_minutes(
                        existing.end_time
                    )

                    if not overlaps(
                        start,
                        end,
                        existing_start,
                        existing_end,
                    ):
                        continue

                    # Existing room conflict.
                    if existing.room_id == room.id:
                        conflict_found = True
                        break

                    # Existing faculty conflict.
                    if (
                        existing.faculty_id
                        == session["faculty_id"]
                    ):
                        conflict_found = True
                        break

                    # Existing batch conflict.
                    if (
                        existing.batch_id
                        == session["batch_id"]
                    ):
                        conflict_found = True
                        break

                if conflict_found:
                    continue

                candidates.append({
                    "session_index": session_index,
                    "room_id": room.id,
                    "room_name": (
                        room.room_name
                        or room.room_number
                    ),
                    "capacity": room.capacity,
                    "batch_id": session["batch_id"],
                    "faculty_id": session["faculty_id"],
                    "batch_size": session["batch_size"],
                    "session_name": session["session_name"],
                    "start": start,
                    "end": end,
                    "wastage": (
                        room.capacity
                        - session["batch_size"]
                    ),
                })

    # -------------------------------------------------
    # 6. CHECK WHETHER EVERY SESSION HAS A CANDIDATE
    # -------------------------------------------------

    missing_sessions = []

    for session in session_data:

        found = any(
            candidate["session_index"] == session["index"]
            for candidate in candidates
        )

        if not found:
            missing_sessions.append(
                session["session_name"]
            )

    if missing_sessions:
        return {
            "status": "INFEASIBLE",
            "message": (
                "No feasible room and time allocation "
                "was found for every requested session."
            ),
            "sessions_without_candidates": missing_sessions,
            "recommendations": [],
        }

    # -------------------------------------------------
    # 7. CREATE OR-TOOLS MODEL
    # -------------------------------------------------

    model = cp_model.CpModel()

    decision_variables = []

    for index, candidate in enumerate(candidates):

        variable = model.new_bool_var(
            f"candidate_{index}"
        )

        candidate["variable"] = variable

        decision_variables.append(candidate)

    # -------------------------------------------------
    # 8. EACH SESSION MUST GET EXACTLY ONE ASSIGNMENT
    # -------------------------------------------------

    for session in session_data:

        session_variables = [
            candidate["variable"]
            for candidate in decision_variables
            if (
                candidate["session_index"]
                == session["index"]
            )
        ]

        model.add(
            sum(session_variables) == 1
        )

    # -------------------------------------------------
    # 9. PREVENT CONFLICTS BETWEEN NEW SESSIONS
    # -------------------------------------------------

    for i in range(len(decision_variables)):

        first = decision_variables[i]

        for j in range(i + 1, len(decision_variables)):

            second = decision_variables[j]

            # One session cannot select multiple candidates.
            if (
                first["session_index"]
                == second["session_index"]
            ):
                continue

            if not overlaps(
                first["start"],
                first["end"],
                second["start"],
                second["end"],
            ):
                continue

            same_room = (
                first["room_id"] == second["room_id"]
            )

            same_faculty = (
                first["faculty_id"]
                == second["faculty_id"]
            )

            same_batch = (
                first["batch_id"]
                == second["batch_id"]
            )

            if same_room or same_faculty or same_batch:

                model.add(
                    first["variable"]
                    + second["variable"]
                    <= 1
                )

    # -------------------------------------------------
    # 10. MINIMISE UNUSED ROOM CAPACITY
    # -------------------------------------------------

    # Capacity wastage is the primary objective.
    # Earlier time slots break ties between equal fits.

    objective_terms = []

    for candidate in decision_variables:

        cost = (
            candidate["wastage"] * 10000
            + candidate["start"]
        )

        objective_terms.append(
            cost * candidate["variable"]
        )

    model.minimize(
        sum(objective_terms)
    )

    # -------------------------------------------------
    # 11. SOLVE OPTIMISATION MODEL
    # -------------------------------------------------

    solver = cp_model.CpSolver()

    solver.parameters.max_time_in_seconds = time_limit

    status = solver.solve(model)

    if status not in (
        cp_model.OPTIMAL,
        cp_model.FEASIBLE,
    ):
        return {
            "status": solver.status_name(status),
            "message": "No feasible optimisation solution found.",
            "recommendations": [],
        }

    # -------------------------------------------------
    # 12. PREPARE RECOMMENDATIONS
    # -------------------------------------------------

    recommendations = []

    total_wastage = 0

    for candidate in decision_variables:

        if solver.value(candidate["variable"]) != 1:
            continue

        total_wastage += candidate["wastage"]

        recommendations.append({
            "session_name": candidate["session_name"],
            "batch_id": candidate["batch_id"],
            "faculty_id": candidate["faculty_id"],
            "room_id": candidate["room_id"],
            "room_name": candidate["room_name"],
            "capacity": candidate["capacity"],
            "batch_size": candidate["batch_size"],
            "start_time": from_minutes(candidate["start"]),
            "end_time": from_minutes(candidate["end"]),
            "duration_minutes": (
                candidate["end"] - candidate["start"]
            ),
            "unused_capacity": candidate["wastage"],
            "schedule_date": schedule_date.isoformat(),
        })

    recommendations.sort(
        key=lambda item: (
            item["start_time"],
            item["room_id"],
        )
    )

    # -------------------------------------------------
    # 13. RETURN RESULT
    # -------------------------------------------------

    return {
        "status": solver.status_name(status),
        "schedule_date": schedule_date.isoformat(),
        "sessions_requested": len(session_data),
        "sessions_allocated": len(recommendations),
        "total_unused_capacity": total_wastage,
        "recommendations": recommendations,
        "message": (
            "Optimised recommendations generated successfully. "
            "No schedules have been saved."
        ),
    }
