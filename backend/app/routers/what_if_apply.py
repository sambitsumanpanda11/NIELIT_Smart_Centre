"""
Admin-only safe Preview / Apply / History / Undo endpoints for What-If Batch Expansion.
- Strictly limited to `batch_expansion` (Room Outage and Infrastructure remain simulation-only).
- Shares the PostgreSQL advisory transaction lock (`acquire_schedule_lock`) with schedules.py.
- Rechecks all constraints at save time inside one atomic transaction (all or none).
- Never guesses `required_lab_type` -> `room_type`.
- Undo cancels only future, non-completed classes created by that exact apply action.
"""

from datetime import date, datetime, time, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.deps import require_admin
from app.core.room_classification import is_teaching_room
from app.core.scheduling_rules import (
    acquire_schedule_lock,
    is_cancelled_status,
    is_completed_status,
    is_faculty_available,
    now_ist,
    parse_hhmm,
    parse_holidays,
    parse_working_days,
    resolve_required_room_types,
    seconds_to_time,
    time_to_seconds,
)
from app.database import get_db
from app.models.database_models import (
    Batch,
    Course,
    Faculty,
    Room,
    Schedule,
    TimetableApplyBatch,
    User,
)
from app.routers.schedules import _check_schedule_conflicts

router = APIRouter(
    prefix="/analytics/what-if/batch-expansion",
    tags=["What-If Batch Expansion Apply"],
)


class BatchExpansionPreviewRequest(BaseModel):
    batch_id: int
    faculty_id: int
    start_date: str
    end_date: str
    sessions_per_week: int = Field(default=3, ge=1, le=14)
    hours_per_session: float = Field(default=2.0, gt=0, le=12)
    daily_start_time: str = "09:00"
    daily_end_time: str = "17:00"
    working_days: str = "0,1,2,3,4"
    holidays: str = ""
    required_room_type: Optional[str] = None


class ProposedClassItem(BaseModel):
    schedule_date: str
    start_time: str
    end_time: str
    room_id: int


class BatchExpansionApplyRequest(BaseModel):
    idempotency_key: str = Field(..., min_length=8, max_length=64)
    batch_id: int
    faculty_id: int
    start_date: str
    end_date: str
    sessions_per_week: int = Field(default=3, ge=1, le=14)
    hours_per_session: float = Field(default=2.0, gt=0, le=12)
    daily_start_time: str = "09:00"
    daily_end_time: str = "17:00"
    working_days: str = "0,1,2,3,4"
    holidays: str = ""
    required_room_type: Optional[str] = None
    items: list[ProposedClassItem]


def _parse_iso_date(raw: str, field_name: str) -> date:
    try:
        return date.fromisoformat((raw or "").strip())
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid {field_name} '{raw}'. Use YYYY-MM-DD.",
        )


def _validate_core_entities(db: Session, batch_id: int, faculty_id: int) -> tuple[Batch, Course, Faculty]:
    batch = db.query(Batch).filter(Batch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Selected batch does not exist.")
    if not batch.course_id:
        raise HTTPException(status_code=400, detail="Selected batch has no linked course.")
    course = db.query(Course).filter(Course.id == batch.course_id).first()
    if not course:
        raise HTTPException(status_code=400, detail="Linked course for the selected batch does not exist.")
    if batch.student_count is None or int(batch.student_count) <= 0:
        raise HTTPException(status_code=400, detail="Selected batch must have student_count > 0.")

    faculty = db.query(Faculty).filter(Faculty.id == faculty_id).first()
    if not faculty:
        raise HTTPException(status_code=404, detail="Selected faculty member does not exist.")
    if not is_faculty_available(faculty):
        raise HTTPException(
            status_code=400,
            detail=(
                f"Faculty '{faculty.full_name}' ({faculty.employee_code}) is not available "
                f"(status: {faculty.availability_status})."
            ),
        )
    return batch, course, faculty


def _validate_date_and_window(
    batch: Batch,
    start_date_raw: str,
    end_date_raw: str,
    daily_start_raw: str,
    daily_end_raw: str,
    hours_per_session: float,
    working_days_raw: str,
    holidays_raw: str,
    *,
    enforce_exact_batch_bounds: bool,
) -> tuple[date, date, time, time, list[int], set[date]]:
    s_date = _parse_iso_date(start_date_raw, "start_date")
    e_date = _parse_iso_date(end_date_raw, "end_date")
    if e_date < s_date:
        raise HTTPException(status_code=400, detail="end_date must be on or after start_date.")

    if enforce_exact_batch_bounds:
        if batch.start_date and s_date < batch.start_date:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"start_date ({s_date.isoformat()}) is before batch start_date "
                    f"({batch.start_date.isoformat()})."
                ),
            )
        if batch.end_date and e_date > batch.end_date:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"end_date ({e_date.isoformat()}) is after batch end_date "
                    f"({batch.end_date.isoformat()})."
                ),
            )

    d_start = parse_hhmm(daily_start_raw, "daily_start_time")
    d_end = parse_hhmm(daily_end_raw, "daily_end_time")
    if d_end <= d_start:
        raise HTTPException(status_code=400, detail="daily_end_time must be after daily_start_time.")

    session_secs = int(round(hours_per_session * 3600))
    window_secs = time_to_seconds(d_end) - time_to_seconds(d_start)
    if session_secs <= 0 or session_secs > window_secs:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Session length ({hours_per_session} hrs) exceeds the daily window "
                f"({d_start.strftime('%H:%M')}–{d_end.strftime('%H:%M')})."
            ),
        )

    wdays = parse_working_days(working_days_raw)
    holiday_set = parse_holidays(holidays_raw)
    return s_date, e_date, d_start, d_end, wdays, holiday_set


def _intervals_overlap(s1: int, e1: int, s2: int, e2: int) -> bool:
    return s1 < e2 and e1 > s2


def _build_slot_plan(
    db: Session,
    *,
    batch: Batch,
    course: Course,
    faculty: Faculty,
    s_date: date,
    e_date: date,
    d_start: time,
    d_end: time,
    sessions_per_week: int,
    hours_per_session: float,
    wdays: list[int],
    holiday_set: set[date],
    matched_room_types: list[str],
) -> tuple[list[dict], int, str]:
    now = now_ist()
    today_ist = now.date()
    now_secs = time_to_seconds(now.time())

    # Clamp effective range to batch start/end dates
    eff_start = max(s_date, batch.start_date) if batch.start_date else s_date
    eff_end = min(e_date, batch.end_date) if batch.end_date else e_date
    if eff_end < eff_start:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Requested date range ({s_date.isoformat()} to {e_date.isoformat()}) does not overlap "
                f"the batch window ({batch.start_date} to {batch.end_date})."
            ),
        )
    if eff_end < today_ist:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot propose classes in the past (today in India time is {today_ist.isoformat()}).",
        )

    all_rooms = db.query(Room).filter(Room.status != "Inactive").order_by(Room.room_number.asc()).all()
    candidate_rooms = [
        r for r in all_rooms
        if is_teaching_room(r.room_type)
        and r.room_type in matched_room_types
        and int(r.capacity or 0) >= int(batch.student_count)
    ]

    if not candidate_rooms:
        raise HTTPException(
            status_code=400,
            detail=(
                f"No active teaching room of type {matched_room_types} can hold "
                f"{batch.student_count} students for batch '{batch.batch_code}'."
            ),
        )

    # Load all existing non-cancelled schedules in the effective window
    existing_rows = (
        db.query(Schedule)
        .filter(
            Schedule.schedule_date >= eff_start,
            Schedule.schedule_date <= eff_end,
        )
        .all()
    )

    room_busy: dict[tuple[int, date], list[tuple[int, int]]] = {}
    fac_busy: dict[tuple[int, date], list[tuple[int, int]]] = {}
    batch_busy: dict[tuple[int, date], list[tuple[int, int]]] = {}
    for sc in existing_rows:
        if is_cancelled_status(sc.status) or not sc.start_time or not sc.end_time:
            continue
        iv = (time_to_seconds(sc.start_time), time_to_seconds(sc.end_time))
        room_busy.setdefault((sc.room_id, sc.schedule_date), []).append(iv)
        if sc.faculty_id is not None:
            fac_busy.setdefault((sc.faculty_id, sc.schedule_date), []).append(iv)
        if sc.batch_id is not None:
            batch_busy.setdefault((sc.batch_id, sc.schedule_date), []).append(iv)

    wday_set = set(wdays)
    session_secs = int(round(hours_per_session * 3600))
    win_start_secs = time_to_seconds(d_start)
    win_end_secs = time_to_seconds(d_end)
    step_secs = 1800  # 30-minute candidate alignment

    # Group eligible dates by ISO week
    weeks_map: dict[tuple[int, int], list[date]] = {}
    cursor = max(eff_start, today_ist)
    while cursor <= eff_end:
        if cursor.weekday() in wday_set and cursor not in holiday_set:
            iso = cursor.isocalendar()
            weeks_map.setdefault((iso.year, iso.week), []).append(cursor)
        cursor += timedelta(days=1)

    proposed: list[dict] = []
    total_needed = len(weeks_map) * sessions_per_week

    for wk in sorted(weeks_map.keys()):
        dates_in_week = weeks_map[wk]
        placed_in_week = 0
        # Spread across days first (one per day before doubling up on a day)
        day_pass = 0
        while placed_in_week < sessions_per_week and day_pass < 6:
            progress = False
            for d in dates_in_week:
                if placed_in_week >= sessions_per_week:
                    break
                # On pass 0 try to avoid placing two sessions on the same day
                if day_pass == 0 and any(p["schedule_date"] == d.isoformat() for p in proposed):
                    continue

                cand_start = win_start_secs
                if d == today_ist and cand_start <= now_secs:
                    # Advance to next 30-min boundary strictly after now (IST)
                    cand_start = ((now_secs // step_secs) + 1) * step_secs

                placed_today = False
                while cand_start + session_secs <= win_end_secs:
                    cand_end = cand_start + session_secs
                    # Check faculty & batch clash first
                    if any(_intervals_overlap(cand_start, cand_end, a, b) for a, b in fac_busy.get((faculty.id, d), [])):
                        cand_start += step_secs
                        continue
                    if any(_intervals_overlap(cand_start, cand_end, a, b) for a, b in batch_busy.get((batch.id, d), [])):
                        cand_start += step_secs
                        continue
                    # Pick first clash-free matching room
                    chosen = None
                    for rm in candidate_rooms:
                        if all(not _intervals_overlap(cand_start, cand_end, a, b) for a, b in room_busy.get((rm.id, d), [])):
                            chosen = rm
                            break
                    if chosen is not None:
                        room_busy.setdefault((chosen.id, d), []).append((cand_start, cand_end))
                        fac_busy.setdefault((faculty.id, d), []).append((cand_start, cand_end))
                        batch_busy.setdefault((batch.id, d), []).append((cand_start, cand_end))
                        proposed.append({
                            "schedule_date": d.isoformat(),
                            "start_time": seconds_to_time(cand_start).strftime("%H:%M"),
                            "end_time": seconds_to_time(cand_end).strftime("%H:%M"),
                            "room_id": chosen.id,
                            "room_number": chosen.room_number,
                            "room_name": chosen.room_name or chosen.room_number,
                            "room_type": chosen.room_type,
                            "room_capacity": chosen.capacity,
                            "batch_id": batch.id,
                            "batch_code": batch.batch_code,
                            "batch_name": batch.batch_name or batch.batch_code,
                            "course_id": course.id,
                            "course_code": course.course_code,
                            "course_name": course.course_name,
                            "faculty_id": faculty.id,
                            "faculty_name": faculty.full_name,
                        })
                        placed_in_week += 1
                        placed_today = True
                        progress = True
                        break
                    cand_start += step_secs
                if placed_today:
                    continue
            if not progress:
                break
            day_pass += 1

    shortfall = max(0, total_needed - len(proposed))
    return proposed, shortfall, f"{eff_start.isoformat()} to {eff_end.isoformat()}"


def _format_user_label(user: User) -> str:
    return (getattr(user, "full_name", None) or getattr(user, "username", None) or f"User #{user.id}").strip()


@router.post("/preview", dependencies=[Depends(require_admin)])
def preview_batch_expansion(
    payload: BatchExpansionPreviewRequest,
    db: Session = Depends(get_db),
):
    batch, course, faculty = _validate_core_entities(db, payload.batch_id, payload.faculty_id)
    s_date, e_date, d_start, d_end, wdays, holiday_set = _validate_date_and_window(
        batch,
        payload.start_date,
        payload.end_date,
        payload.daily_start_time,
        payload.daily_end_time,
        payload.hours_per_session,
        payload.working_days,
        payload.holidays,
        enforce_exact_batch_bounds=False,
    )

    avail_room_types = {
        r.room_type
        for r in db.query(Room).filter(Room.status != "Inactive").all()
        if is_teaching_room(r.room_type) and r.room_type
    }
    mapping = resolve_required_room_types(
        course.required_lab_type,
        payload.required_room_type,
        avail_room_types,
    )

    proposed, shortfall, eff_range = _build_slot_plan(
        db,
        batch=batch,
        course=course,
        faculty=faculty,
        s_date=s_date,
        e_date=e_date,
        d_start=d_start,
        d_end=d_end,
        sessions_per_week=payload.sessions_per_week,
        hours_per_session=payload.hours_per_session,
        wdays=wdays,
        holiday_set=holiday_set,
        matched_room_types=mapping["matched_room_types"],
    )

    return {
        "scenario": "batch_expansion",
        "effective_date_range": eff_range,
        "batch": {
            "id": batch.id,
            "batch_code": batch.batch_code,
            "batch_name": batch.batch_name,
            "student_count": batch.student_count,
            "start_date": batch.start_date.isoformat() if batch.start_date else None,
            "end_date": batch.end_date.isoformat() if batch.end_date else None,
        },
        "course": {
            "id": course.id,
            "course_code": course.course_code,
            "course_name": course.course_name,
            "required_lab_type": course.required_lab_type,
        },
        "faculty": {
            "id": faculty.id,
            "employee_code": faculty.employee_code,
            "full_name": faculty.full_name,
            "availability_status": faculty.availability_status,
        },
        "room_type_mapping": mapping,
        "proposed_classes": proposed,
        "proposed_count": len(proposed),
        "shortfall_count": shortfall,
        "not_checked": ["equipment and software"],
    }


@router.post("/apply")
def apply_batch_expansion(
    payload: BatchExpansionApplyRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    if not payload.items:
        raise HTTPException(status_code=400, detail="Select at least one class to apply.")

    key = payload.idempotency_key.strip()
    if len(key) < 8:
        raise HTTPException(status_code=400, detail="Invalid idempotency_key.")

    try:
        # Shared advisory transaction lock with POST/PUT /schedules/
        acquire_schedule_lock(db)

        dup = (
            db.query(TimetableApplyBatch)
            .filter(TimetableApplyBatch.idempotency_key == key)
            .first()
        )
        if dup is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Duplicate submission rejected (already applied as batch #{dup.id}).",
            )

        batch, course, faculty = _validate_core_entities(db, payload.batch_id, payload.faculty_id)
        s_date, e_date, d_start, d_end, wdays, holiday_set = _validate_date_and_window(
            batch,
            payload.start_date,
            payload.end_date,
            payload.daily_start_time,
            payload.daily_end_time,
            payload.hours_per_session,
            payload.working_days,
            payload.holidays,
            enforce_exact_batch_bounds=True,
        )

        avail_room_types = {
            r.room_type
            for r in db.query(Room).filter(Room.status != "Inactive").all()
            if is_teaching_room(r.room_type) and r.room_type
        }
        mapping = resolve_required_room_types(
            course.required_lab_type,
            payload.required_room_type,
            avail_room_types,
        )
        matched_types = set(mapping["matched_room_types"])

        now = now_ist()
        today_ist = now.date()
        now_secs = time_to_seconds(now.time())
        wday_set = set(wdays)
        expected_secs = int(round(payload.hours_per_session * 3600))
        win_start_secs = time_to_seconds(d_start)
        win_end_secs = time_to_seconds(d_end)

        parsed_rows: list[tuple[date, time, time, Room]] = []
        week_counts: dict[tuple[int, int], int] = {}
        seen_slots: list[tuple[date, int, int, int]] = []

        for idx, item in enumerate(payload.items, start=1):
            sd = _parse_iso_date(item.schedule_date, f"items[{idx}].schedule_date")
            st = parse_hhmm(item.start_time, f"items[{idx}].start_time")
            et = parse_hhmm(item.end_time, f"items[{idx}].end_time")

            if sd < s_date or sd > e_date:
                raise HTTPException(
                    status_code=400,
                    detail=f"Row {idx} ({sd.isoformat()}) is outside requested date range {s_date.isoformat()}..{e_date.isoformat()}.",
                )
            if batch.start_date and sd < batch.start_date:
                raise HTTPException(
                    status_code=400,
                    detail=f"Row {idx} ({sd.isoformat()}) is before batch start_date {batch.start_date.isoformat()}.",
                )
            if batch.end_date and sd > batch.end_date:
                raise HTTPException(
                    status_code=400,
                    detail=f"Row {idx} ({sd.isoformat()}) is after batch end_date {batch.end_date.isoformat()}.",
                )
            if sd.weekday() not in wday_set:
                raise HTTPException(
                    status_code=400,
                    detail=f"Row {idx} ({sd.isoformat()}) is not on an allowed working day.",
                )
            if sd in holiday_set:
                raise HTTPException(
                    status_code=400,
                    detail=f"Row {idx} ({sd.isoformat()}) falls on a configured holiday.",
                )
            if et <= st:
                raise HTTPException(
                    status_code=400,
                    detail=f"Row {idx}: end_time must be after start_time.",
                )

            st_secs = time_to_seconds(st)
            et_secs = time_to_seconds(et)
            if sd < today_ist or (sd == today_ist and st_secs <= now_secs):
                raise HTTPException(
                    status_code=400,
                    detail=f"Row {idx} ({sd.isoformat()} {st.strftime('%H:%M')}) is in the past (India time).",
                )
            if st_secs < win_start_secs or et_secs > win_end_secs:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Row {idx} ({st.strftime('%H:%M')}–{et.strftime('%H:%M')}) is outside daily window "
                        f"{d_start.strftime('%H:%M')}–{d_end.strftime('%H:%M')}."
                    ),
                )
            if abs((et_secs - st_secs) - expected_secs) > 1:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Row {idx} duration does not match configured session length "
                        f"({payload.hours_per_session} hrs)."
                    ),
                )

            iso = sd.isocalendar()
            wk_key = (iso.year, iso.week)
            week_counts[wk_key] = week_counts.get(wk_key, 0) + 1
            if week_counts[wk_key] > payload.sessions_per_week:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"ISO week {wk_key[0]}-W{wk_key[1]:02d} exceeds sessions_per_week "
                        f"limit ({payload.sessions_per_week})."
                    ),
                )

            room = db.query(Room).filter(Room.id == item.room_id).first()
            if not room or (room.status or "").strip().lower() == "inactive":
                raise HTTPException(status_code=400, detail=f"Row {idx}: Room #{item.room_id} not found or inactive.")
            if not is_teaching_room(room.room_type):
                raise HTTPException(
                    status_code=400,
                    detail=f"Row {idx}: Room '{room.room_number}' is a non-teaching room ({room.room_type}).",
                )
            if room.room_type not in matched_types:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Row {idx}: Room '{room.room_number}' ({room.room_type}) does not match "
                        f"required room type(s) {sorted(matched_types)}."
                    ),
                )
            if int(room.capacity or 0) < int(batch.student_count):
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Row {idx}: Room '{room.room_number}' capacity ({room.capacity}) is below "
                        f"batch size ({batch.student_count})."
                    ),
                )

            # Check overlap inside the submitted batch itself
            for prev_d, prev_s, prev_e, _prev_r in seen_slots:
                if prev_d == sd and _intervals_overlap(st_secs, et_secs, prev_s, prev_e):
                    raise HTTPException(
                        status_code=409,
                        detail=(
                            f"Conflict within selected classes on {sd.isoformat()} "
                            f"({st.strftime('%H:%M')}–{et.strftime('%H:%M')} overlaps another selected row)."
                        ),
                    )
            seen_slots.append((sd, st_secs, et_secs, room.id))

            # Recheck room, faculty, and batch clashes against DB using shared schedules.py logic
            try:
                _check_schedule_conflicts(
                    db,
                    schedule_date=sd,
                    start_time=st,
                    end_time=et,
                    room_id=room.id,
                    faculty_id=faculty.id,
                    batch_id=batch.id,
                    status="Scheduled",
                )
            except HTTPException as conflict_exc:
                raise HTTPException(status_code=409, detail=conflict_exc.detail)

            parsed_rows.append((sd, st, et, room))

        apply_record = TimetableApplyBatch(
            idempotency_key=key,
            batch_id=batch.id,
            course_id=course.id,
            faculty_id=faculty.id,
            scenario="batch_expansion",
            start_date=s_date,
            end_date=e_date,
            daily_start_time=d_start,
            daily_end_time=d_end,
            sessions_per_week=payload.sessions_per_week,
            hours_per_session=payload.hours_per_session,
            working_days=",".join(str(d) for d in wdays),
            holidays=",".join(sorted(h.isoformat() for h in holiday_set)),
            required_room_type=mapping.get("required_lab_type") or mapping.get("requested_room_type"),
            created_schedule_count=len(parsed_rows),
            status="Applied",
            applied_by_user_id=current_user.id,
            applied_by_name=_format_user_label(current_user),
            applied_at=datetime.utcnow(),
        )
        db.add(apply_record)
        db.flush()

        created_ids: list[int] = []
        for sd, st, et, room in parsed_rows:
            sched = Schedule(
                batch_id=batch.id,
                room_id=room.id,
                faculty_id=faculty.id,
                schedule_date=sd,
                start_time=st,
                end_time=et,
                training_hours=round(payload.hours_per_session, 2),
                status="Scheduled",
                created_at=datetime.utcnow(),
                apply_batch_id=apply_record.id,
            )
            db.add(sched)
            db.flush()
            created_ids.append(sched.id)

        db.commit()
        return {
            "message": f"Saved {len(created_ids)} class(es) to the timetable.",
            "apply_batch_id": apply_record.id,
            "created_schedule_count": len(created_ids),
            "created_schedule_ids": created_ids,
            "applied_by_name": apply_record.applied_by_name,
            "applied_at": apply_record.applied_at.isoformat(),
            "room_type_mapping": mapping,
            "not_checked": ["equipment and software"],
        }
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate submission or database conflict detected; no classes were saved.",
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


@router.get("/history", dependencies=[Depends(require_admin)])
def list_apply_history(db: Session = Depends(get_db)):
    records = (
        db.query(TimetableApplyBatch)
        .order_by(TimetableApplyBatch.applied_at.desc(), TimetableApplyBatch.id.desc())
        .all()
    )
    batches = {b.id: b for b in db.query(Batch).all()}
    courses = {c.id: c for c in db.query(Course).all()}
    faculties = {f.id: f for f in db.query(Faculty).all()}

    out = []
    for rec in records:
        b = batches.get(rec.batch_id)
        c = courses.get(rec.course_id)
        f = faculties.get(rec.faculty_id)
        out.append({
            "id": rec.id,
            "status": rec.status,
            "batch_id": rec.batch_id,
            "batch_code": b.batch_code if b else None,
            "batch_name": b.batch_name if b else None,
            "course_code": c.course_code if c else None,
            "course_name": c.course_name if c else None,
            "faculty_id": rec.faculty_id,
            "faculty_name": f.full_name if f else None,
            "start_date": rec.start_date.isoformat() if rec.start_date else None,
            "end_date": rec.end_date.isoformat() if rec.end_date else None,
            "sessions_per_week": rec.sessions_per_week,
            "hours_per_session": rec.hours_per_session,
            "created_schedule_count": rec.created_schedule_count,
            "applied_by_name": rec.applied_by_name,
            "applied_at": rec.applied_at.isoformat() if rec.applied_at else None,
            "undone_by_name": rec.undone_by_name,
            "undone_at": rec.undone_at.isoformat() if rec.undone_at else None,
        })
    return out


@router.post("/{apply_batch_id}/undo")
def undo_batch_expansion(
    apply_batch_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    acquire_schedule_lock(db)
    rec = (
        db.query(TimetableApplyBatch)
        .filter(TimetableApplyBatch.id == apply_batch_id)
        .with_for_update()
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Apply batch record not found.")
    if rec.status == "Undone":
        raise HTTPException(status_code=409, detail="This apply action has already been undone.")

    now = now_ist()
    today_ist = now.date()
    now_secs = time_to_seconds(now.time())

    rows = (
        db.query(Schedule)
        .filter(Schedule.apply_batch_id == apply_batch_id)
        .all()
    )

    cancelled_count = 0
    skipped_past = 0
    skipped_completed = 0
    skipped_already_cancelled = 0

    for sc in rows:
        if is_cancelled_status(sc.status):
            skipped_already_cancelled += 1
            continue
        if is_completed_status(sc.status):
            skipped_completed += 1
            continue
        st_secs = time_to_seconds(sc.start_time) if sc.start_time else 0
        if sc.schedule_date < today_ist or (sc.schedule_date == today_ist and st_secs <= now_secs):
            skipped_past += 1
            continue
        sc.status = "Cancelled"
        cancelled_count += 1

    rec.status = "Undone"
    rec.undone_by_user_id = current_user.id
    rec.undone_by_name = _format_user_label(current_user)
    rec.undone_at = datetime.utcnow()
    db.commit()

    skipped_total = skipped_past + skipped_completed + skipped_already_cancelled
    return {
        "message": (
            f"Cancelled {cancelled_count} future class(es). "
            f"Skipped {skipped_total} class(es) (past: {skipped_past}, completed: {skipped_completed}, already cancelled: {skipped_already_cancelled})."
        ),
        "apply_batch_id": rec.id,
        "status": rec.status,
        "cancelled_count": cancelled_count,
        "skipped_count": skipped_total,
        "skipped_past": skipped_past,
        "skipped_completed": skipped_completed,
        "skipped_already_cancelled": skipped_already_cancelled,
        "undone_by_name": rec.undone_by_name,
        "undone_at": rec.undone_at.isoformat(),
    }
