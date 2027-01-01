"""
Weekly Timetable Generator powered by Google OR-Tools CP-SAT.

Rules:
- Monday–Friday only, skipping optional comma-separated holidays (no Holiday table).
- Window 09:00–17:00, lunch 13:00–14:00 excluded (valid 2h slots: 09:00–11:00, 11:00–13:00, 14:00–16:00).
- One 2-hour session per Active batch per eligible day within the batch's [start_date, end_date].
- Fixed faculty per batch (batches.faculty_id). Never assigns faculty randomly.
- If a batch already has a non-cancelled session on a date, skip that date and report it.
- Teaching rooms only (is_teaching_room), room.capacity >= batch.student_count,
  strict explicit required_lab_type mapping, and required equipment match when equipment data exists.
- No room, faculty, or batch overlaps (including with existing non-cancelled schedules).
- Atomic apply rechecks every constraint under acquire_schedule_lock(db).
"""

from datetime import date, datetime, time, timedelta
from typing import Optional

from fastapi import HTTPException
from ortools.sat.python import cp_model
from sqlalchemy.orm import Session

from app.core.room_classification import is_teaching_room
from app.core.scheduling_rules import (
    acquire_schedule_lock,
    is_cancelled_status,
    is_faculty_available,
    parse_holidays,
    resolve_required_room_types,
    time_to_seconds,
)
from app.models.database_models import Batch, Course, Equipment, Faculty, Room, Schedule

WEEKLY_DAY_START = time(9, 0)
WEEKLY_DAY_END = time(17, 0)
LUNCH_START = time(13, 0)
LUNCH_END = time(14, 0)
SESSION_DURATION_HOURS = 2.0

# Non-overlapping 2-hour slots inside 09:00–17:00 excluding lunch 13:00–14:00
VALID_TWO_HOUR_SLOTS: tuple[tuple[time, time], ...] = (
    (time(9, 0), time(11, 0)),
    (time(11, 0), time(13, 0)),
    (time(14, 0), time(16, 0)),
)


def _overlaps_time(s1: time, e1: time, s2: time, e2: time) -> bool:
    return s1 < e2 and e1 > s2


def _overlaps_lunch(s: time, e: time) -> bool:
    return _overlaps_time(s, e, LUNCH_START, LUNCH_END)


def _room_matches_equipment(room: Room, course: Optional[Course], room_equipment_map: dict[int, list[Equipment]]) -> tuple[bool, Optional[str]]:
    """
    If course.required_equipment is set AND the room has recorded equipment rows,
    check that each comma-separated keyword matches at least one active item's
    category, name, or model. If no equipment rows exist for that room, do not
    invent a failure — only flag when actual equipment records exist and fail.
    """
    if not course or not (course.required_equipment or "").strip():
        return True, None
    items = room_equipment_map.get(room.id) or []
    if not items:
        return True, None
    active_text = " ".join(
        f"{eq.category or ''} {eq.equipment_name or ''} {eq.model or ''} {eq.brand or ''}".lower()
        for eq in items
        if (eq.status or "Active").strip().lower() == "active"
    )
    tokens = [t.strip().lower() for t in course.required_equipment.split(",") if t.strip()]
    missing = [t for t in tokens if t not in active_text]
    if missing:
        return False, f"Room {room.room_number} missing recorded equipment matching: {', '.join(missing)}"
    return True, None


def generate_weekly_preview(
    db: Session,
    *,
    start_date: date,
    end_date: date,
    holidays_raw: str = "",
) -> dict:
    if end_date < start_date:
        raise HTTPException(status_code=400, detail="end_date must be on or after start_date.")

    holiday_set = parse_holidays(holidays_raw)

    # Eligible Mon–Fri dates excluding holidays
    eligible_dates: list[date] = []
    skipped_holidays: list[str] = []
    cursor = start_date
    while cursor <= end_date:
        if cursor.weekday() < 5:
            if cursor in holiday_set:
                skipped_holidays.append(cursor.isoformat())
            else:
                eligible_dates.append(cursor)
        cursor += timedelta(days=1)

    active_batches = (
        db.query(Batch)
        .filter(Batch.status.ilike("Active"))
        .order_by(Batch.id.asc())
        .all()
    )
    courses = {c.id: c for c in db.query(Course).all()}
    faculties = {f.id: f for f in db.query(Faculty).all()}
    active_teaching_rooms = [
        r for r in db.query(Room).filter(Room.status != "Inactive").order_by(Room.room_number.asc()).all()
        if (r.status or "Active").strip().lower() not in {"maintenance", "closed", "disabled", "inactive"}
        and is_teaching_room(r.room_type)
    ]
    avail_room_types = {r.room_type for r in active_teaching_rooms if r.room_type}

    eq_rows = db.query(Equipment).filter(Equipment.room_id.isnot(None)).all()
    room_equipment_map: dict[int, list[Equipment]] = {}
    for eq in eq_rows:
        room_equipment_map.setdefault(eq.room_id, []).append(eq)

    # Load existing non-cancelled schedules in [start_date, end_date]
    existing_rows = (
        db.query(Schedule)
        .filter(Schedule.schedule_date >= start_date, Schedule.schedule_date <= end_date)
        .all()
    )
    existing_active = [sc for sc in existing_rows if not is_cancelled_status(sc.status)]

    proposed: list[dict] = []
    skipped_existing: list[dict] = []
    unscheduled: list[dict] = []

    for d in eligible_dates:
        day_existing = [sc for sc in existing_active if sc.schedule_date == d]
        day_batches_to_solve: list[dict] = []

        for b in active_batches:
            # Respect batch start/end date bounds
            if b.start_date and d < b.start_date:
                continue
            if b.end_date and d > b.end_date:
                continue

            # Requirement #4: skip dates where batch already has a non-cancelled session
            existing_for_batch = [sc for sc in day_existing if sc.batch_id == b.id]
            if existing_for_batch:
                skipped_existing.append({
                    "schedule_date": d.isoformat(),
                    "batch_id": b.id,
                    "batch_code": b.batch_code,
                    "batch_name": b.batch_name or b.batch_code,
                    "existing_schedule_id": existing_for_batch[0].id,
                    "reason": "Batch already has a non-cancelled session on this date.",
                })
                continue

            # Must have fixed faculty assigned (NEVER assign randomly)
            if not b.faculty_id:
                unscheduled.append({
                    "schedule_date": d.isoformat(),
                    "batch_id": b.id,
                    "batch_code": b.batch_code,
                    "batch_name": b.batch_name or b.batch_code,
                    "reason": "No fixed faculty assigned to batch (batches.faculty_id is empty).",
                })
                continue

            fac = faculties.get(b.faculty_id)
            if not fac:
                unscheduled.append({
                    "schedule_date": d.isoformat(),
                    "batch_id": b.id,
                    "batch_code": b.batch_code,
                    "batch_name": b.batch_name or b.batch_code,
                    "reason": f"Assigned faculty ID {b.faculty_id} not found.",
                })
                continue
            if not is_faculty_available(fac):
                unscheduled.append({
                    "schedule_date": d.isoformat(),
                    "batch_id": b.id,
                    "batch_code": b.batch_code,
                    "batch_name": b.batch_name or b.batch_code,
                    "reason": f"Assigned faculty '{fac.full_name}' is unavailable ({fac.availability_status}).",
                })
                continue

            course = courses.get(b.course_id)
            try:
                mapping = resolve_required_room_types(
                    course.required_lab_type if course else None,
                    None,
                    avail_room_types,
                )
            except HTTPException as exc:
                unscheduled.append({
                    "schedule_date": d.isoformat(),
                    "batch_id": b.id,
                    "batch_code": b.batch_code,
                    "batch_name": b.batch_name or b.batch_code,
                    "reason": exc.detail,
                })
                continue

            allowed_types = set(mapping["matched_room_types"])
            sized_rooms = [r for r in active_teaching_rooms if r.room_type in allowed_types and int(r.capacity or 0) >= int(b.student_count or 0)]
            if not sized_rooms:
                unscheduled.append({
                    "schedule_date": d.isoformat(),
                    "batch_id": b.id,
                    "batch_code": b.batch_code,
                    "batch_name": b.batch_name or b.batch_code,
                    "reason": f"No active teaching room of type {sorted(allowed_types)} with capacity >= {b.student_count}.",
                })
                continue

            # Check equipment if recorded
            eligible_rooms = []
            last_eq_err = None
            for rm in sized_rooms:
                ok_eq, eq_err = _room_matches_equipment(rm, course, room_equipment_map)
                if ok_eq:
                    eligible_rooms.append(rm)
                else:
                    last_eq_err = eq_err
            if not eligible_rooms:
                unscheduled.append({
                    "schedule_date": d.isoformat(),
                    "batch_id": b.id,
                    "batch_code": b.batch_code,
                    "batch_name": b.batch_name or b.batch_code,
                    "reason": last_eq_err or "No room matches required course equipment.",
                })
                continue

            day_batches_to_solve.append({
                "batch": b,
                "course": course,
                "faculty": fac,
                "rooms": eligible_rooms,
            })

        if not day_batches_to_solve:
            continue

        # Build feasible (batch, room, slot) candidates for this day
        candidates = []
        for b_idx, entry in enumerate(day_batches_to_solve):
            b = entry["batch"]
            fac = entry["faculty"]
            for rm in entry["rooms"]:
                for s_t, e_t in VALID_TWO_HOUR_SLOTS:
                    conflict = False
                    for sc in day_existing:
                        if not sc.start_time or not sc.end_time:
                            continue
                        if not _overlaps_time(s_t, e_t, sc.start_time, sc.end_time):
                            continue
                        if sc.room_id == rm.id or sc.faculty_id == fac.id or sc.batch_id == b.id:
                            conflict = True
                            break
                    if not conflict:
                        candidates.append({
                            "b_idx": b_idx,
                            "batch": b,
                            "course": entry["course"],
                            "faculty": fac,
                            "room": rm,
                            "start_time": s_t,
                            "end_time": e_t,
                            "wastage": int(rm.capacity) - int(b.student_count),
                        })

        # OR-Tools CP-SAT: maximise scheduled batches, minimise seat wastage
        model = cp_model.CpModel()
        vars_by_batch: dict[int, list] = {i: [] for i in range(len(day_batches_to_solve))}
        cand_vars = []
        for c_idx, cand in enumerate(candidates):
            v = model.new_bool_var(f"c_{c_idx}")
            cand_vars.append((cand, v))
            vars_by_batch[cand["b_idx"]].append(v)

        for b_idx, vlist in vars_by_batch.items():
            if vlist:
                model.add(sum(vlist) <= 1)

        # No two selected candidates share room or faculty in the same time slot
        for i in range(len(cand_vars)):
            ci, vi = cand_vars[i]
            for j in range(i + 1, len(cand_vars)):
                cj, vj = cand_vars[j]
                if ci["b_idx"] == cj["b_idx"]:
                    continue
                if not _overlaps_time(ci["start_time"], ci["end_time"], cj["start_time"], cj["end_time"]):
                    continue
                if ci["room"].id == cj["room"].id or ci["faculty"].id == cj["faculty"].id:
                    model.add(vi + vj <= 1)

        # Primary: maximize scheduled count (-1_000_000 * count); Secondary: minimize wastage & prefer earlier slot
        obj_terms = []
        for cand, v in cand_vars:
            score = -1_000_000 + cand["wastage"] * 100 + time_to_seconds(cand["start_time"]) // 600
            obj_terms.append(score * v)
        if obj_terms:
            model.minimize(sum(obj_terms))

        solver = cp_model.CpSolver()
        solver.parameters.max_time_in_seconds = 5.0
        status = solver.solve(model)

        placed_b_idxs: set[int] = set()
        if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            for cand, v in cand_vars:
                if solver.value(v) == 1:
                    placed_b_idxs.add(cand["b_idx"])
                    b = cand["batch"]
                    c = cand["course"]
                    f = cand["faculty"]
                    rm = cand["room"]
                    proposed.append({
                        "schedule_date": d.isoformat(),
                        "start_time": cand["start_time"].strftime("%H:%M:00"),
                        "end_time": cand["end_time"].strftime("%H:%M:00"),
                        "training_hours": SESSION_DURATION_HOURS,
                        "batch_id": b.id,
                        "batch_code": b.batch_code,
                        "batch_name": b.batch_name or b.batch_code,
                        "student_count": b.student_count,
                        "course_id": c.id if c else None,
                        "course_name": c.course_name if c else None,
                        "faculty_id": f.id,
                        "faculty_name": f.full_name,
                        "room_id": rm.id,
                        "room_number": rm.room_number,
                        "room_name": rm.room_name or rm.room_number,
                        "room_type": rm.room_type,
                        "room_capacity": rm.capacity,
                        "status": "Scheduled",
                    })

        for b_idx, entry in enumerate(day_batches_to_solve):
            if b_idx not in placed_b_idxs:
                b = entry["batch"]
                has_any = len(vars_by_batch[b_idx]) > 0
                unscheduled.append({
                    "schedule_date": d.isoformat(),
                    "batch_id": b.id,
                    "batch_code": b.batch_code,
                    "batch_name": b.batch_name or b.batch_code,
                    "reason": (
                        "Could not fit without clashing with another batch's room or faculty slot on this day."
                        if has_any
                        else "All valid 2-hour slots (09:00–11:00, 11:00–13:00, 14:00–16:00) conflict with existing schedules."
                    ),
                })

    return {
        "status": "OK" if not unscheduled else "PARTIAL",
        "start_date": start_date.isoformat(),
        "end_date": end_date.isoformat(),
        "eligible_dates": [d.isoformat() for d in eligible_dates],
        "skipped_holidays": skipped_holidays,
        "lunch_break": "13:00-14:00",
        "daily_window": "09:00-17:00",
        "valid_slots": [f"{s.strftime('%H:%M')}-{e.strftime('%H:%M')}" for s, e in VALID_TWO_HOUR_SLOTS],
        "proposed_sessions": proposed,
        "proposed_count": len(proposed),
        "skipped_existing": skipped_existing,
        "skipped_existing_count": len(skipped_existing),
        "unscheduled": unscheduled,
        "unscheduled_count": len(unscheduled),
    }


def apply_weekly_sessions(
    db: Session,
    *,
    items: list[dict],
    holidays_raw: str = "",
) -> dict:
    """
    Atomically recheck and persist all confirmed weekly sessions in ONE transaction.
    If ANY session fails validation or conflict checks, nothing is saved.
    """
    if not items:
        raise HTTPException(status_code=400, detail="No sessions selected to save.")

    holiday_set = parse_holidays(holidays_raw)
    acquire_schedule_lock(db)

    eq_rows = db.query(Equipment).filter(Equipment.room_id.isnot(None)).all()
    room_equipment_map: dict[int, list[Equipment]] = {}
    for eq in eq_rows:
        room_equipment_map.setdefault(eq.room_id, []).append(eq)

    created: list[Schedule] = []
    seen_intervals: list[tuple] = []
    seen_batch_dates: set[tuple[int, date]] = set()

    try:
        for idx, item in enumerate(items, start=1):
            sd = date.fromisoformat(str(item["schedule_date"])) if not isinstance(item["schedule_date"], date) else item["schedule_date"]
            st = time.fromisoformat(str(item["start_time"])) if not isinstance(item["start_time"], time) else item["start_time"]
            et = time.fromisoformat(str(item["end_time"])) if not isinstance(item["end_time"], time) else item["end_time"]

            if sd.weekday() >= 5:
                raise HTTPException(status_code=400, detail=f"Row {idx}: {sd.isoformat()} is a weekend (Mon–Fri only).")
            if sd in holiday_set:
                raise HTTPException(status_code=400, detail=f"Row {idx}: {sd.isoformat()} is marked as a holiday.")
            if st < WEEKLY_DAY_START or et > WEEKLY_DAY_END or et <= st:
                raise HTTPException(status_code=400, detail=f"Row {idx}: Time must be within 09:00–17:00.")
            if _overlaps_lunch(st, et):
                raise HTTPException(status_code=400, detail=f"Row {idx}: Session overlaps lunch break (13:00–14:00).")
            dur_secs = time_to_seconds(et) - time_to_seconds(st)
            if abs(dur_secs - 7200) > 1:
                raise HTTPException(status_code=400, detail=f"Row {idx}: Weekly session must be exactly 2 hours.")

            batch = db.query(Batch).filter(Batch.id == int(item["batch_id"])).first()
            if not batch or (batch.status or "").strip().lower() != "active":
                raise HTTPException(status_code=400, detail=f"Row {idx}: Batch #{item['batch_id']} is not Active.")
            if batch.start_date and sd < batch.start_date:
                raise HTTPException(status_code=400, detail=f"Row {idx}: {sd.isoformat()} is before batch start_date.")
            if batch.end_date and sd > batch.end_date:
                raise HTTPException(status_code=400, detail=f"Row {idx}: {sd.isoformat()} is after batch end_date.")

            # Requirement #4 recheck: never create a second non-cancelled session for a batch on the same date
            if (batch.id, sd) in seen_batch_dates:
                raise HTTPException(
                    status_code=409,
                    detail=f"Row {idx}: Duplicate session for batch {batch.batch_code} on {sd.isoformat()} in submitted plan.",
                )
            existing_same_day = [
                sc for sc in db.query(Schedule).filter(
                    Schedule.batch_id == batch.id,
                    Schedule.schedule_date == sd,
                ).all()
                if not is_cancelled_status(sc.status)
            ]
            if existing_same_day:
                raise HTTPException(
                    status_code=409,
                    detail=f"Row {idx}: Batch {batch.batch_code} already has a non-cancelled session on {sd.isoformat()}.",
                )
            seen_batch_dates.add((batch.id, sd))

            if not batch.faculty_id or int(item["faculty_id"]) != int(batch.faculty_id):
                raise HTTPException(
                    status_code=400,
                    detail=f"Row {idx}: Faculty must match the batch's fixed assigned faculty (batches.faculty_id).",
                )
            fac = db.query(Faculty).filter(Faculty.id == batch.faculty_id).first()
            if not fac or not is_faculty_available(fac):
                raise HTTPException(status_code=400, detail=f"Row {idx}: Assigned faculty is unavailable.")

            room = db.query(Room).filter(Room.id == int(item["room_id"])).first()
            if not room or (room.status or "Active").strip().lower() in {"maintenance", "closed", "disabled", "inactive"}:
                raise HTTPException(status_code=400, detail=f"Row {idx}: Room #{item['room_id']} is not active.")
            if not is_teaching_room(room.room_type):
                raise HTTPException(status_code=400, detail=f"Row {idx}: Room {room.room_number} is a non-teaching room.")
            if int(room.capacity or 0) < int(batch.student_count or 0):
                raise HTTPException(
                    status_code=400,
                    detail=f"Row {idx}: Room {room.room_number} capacity ({room.capacity}) < batch size ({batch.student_count}).",
                )

            course = db.query(Course).filter(Course.id == batch.course_id).first()
            ok_eq, eq_err = _room_matches_equipment(room, course, room_equipment_map)
            if not ok_eq:
                raise HTTPException(status_code=400, detail=f"Row {idx}: {eq_err}")

            # Check overlap inside payload
            for p_d, p_s, p_e, p_r, p_f, p_b in seen_intervals:
                if p_d == sd and _overlaps_time(st, et, p_s, p_e):
                    if p_r == room.id or p_f == fac.id or p_b == batch.id:
                        raise HTTPException(
                            status_code=409,
                            detail=f"Row {idx}: Internal conflict on {sd.isoformat()} ({st.strftime('%H:%M')}–{et.strftime('%H:%M')}).",
                        )

            # Check overlap against DB
            day_existing = [
                sc for sc in db.query(Schedule).filter(Schedule.schedule_date == sd).all()
                if not is_cancelled_status(sc.status)
            ]
            for sc in day_existing:
                if sc.start_time and sc.end_time and _overlaps_time(st, et, sc.start_time, sc.end_time):
                    if sc.room_id == room.id:
                        raise HTTPException(status_code=409, detail=f"Row {idx}: Room conflict on {sd.isoformat()}.")
                    if sc.faculty_id == fac.id:
                        raise HTTPException(status_code=409, detail=f"Row {idx}: Faculty conflict on {sd.isoformat()}.")
                    if sc.batch_id == batch.id:
                        raise HTTPException(status_code=409, detail=f"Row {idx}: Batch conflict on {sd.isoformat()}.")

            seen_intervals.append((sd, st, et, room.id, fac.id, batch.id))

            sched = Schedule(
                batch_id=batch.id,
                room_id=room.id,
                faculty_id=fac.id,
                schedule_date=sd,
                start_time=st,
                end_time=et,
                training_hours=SESSION_DURATION_HOURS,
                status="Scheduled",
                created_at=datetime.utcnow(),
            )
            db.add(sched)
            created.append(sched)

        db.commit()
        for sched in created:
            db.refresh(sched)
        return {
            "message": f"Saved {len(created)} weekly session(s) in one transaction.",
            "created_count": len(created),
            "created_ids": [s.id for s in created],
        }
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise
