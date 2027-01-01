import csv
import io

from fastapi.responses import StreamingResponse
from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.models.database_models import Schedule



from app.core.deps import require_permission
from app.database import get_db
from app.models.database_models import (
    Room,
    ResourceUtilisation,
    Schedule,
    Batch,
    Faculty
)

router = APIRouter(
    prefix="/analytics",
    tags=["Analytics"]
)


@router.get("/room-utilisation", deprecated=True)
def room_utilisation(db: Session = Depends(get_db)):

    results = (
        db.query(
            Room.id,
            Room.room_number,
            Room.room_name,
            Room.room_type,
            func.sum(
                ResourceUtilisation.available_hours
            ).label("total_available_hours"),
            func.sum(
                ResourceUtilisation.occupied_hours
            ).label("total_occupied_hours")
        )
        .join(
            ResourceUtilisation,
            Room.id == ResourceUtilisation.room_id
        )
        .group_by(
            Room.id,
            Room.room_number,
            Room.room_name,
            Room.room_type
        )
        .all()
    )

    response = []

    for row in results:

        available = float(row.total_available_hours or 0)
        occupied = float(row.total_occupied_hours or 0)

        if available > 0:
            percentage = round(
                (occupied / available) * 100,
                2
            )
        else:
            percentage = 0

        if percentage < 30:
            category = "Under-utilised"
        elif percentage <= 60:
            category = "Moderately utilised"
        else:
            category = "Highly utilised"

        response.append({
            "room_id": row.id,
            "room_number": row.room_number,
            "room_name": row.room_name,
            "room_type": row.room_type,
            "total_available_hours": available,
            "total_occupied_hours": occupied,
            "utilisation_percentage": percentage,
            "category": category
        })

    return response

@router.get("/summary", deprecated=True)
def analytics_summary(db: Session = Depends(get_db)):

    results = (
        db.query(
            Room.id,
            func.sum(
                ResourceUtilisation.available_hours
            ).label("available_hours"),
            func.sum(
                ResourceUtilisation.occupied_hours
            ).label("occupied_hours")
        )
        .join(
            ResourceUtilisation,
            Room.id == ResourceUtilisation.room_id
        )
        .group_by(Room.id)
        .all()
    )

    total_available = 0
    total_occupied = 0

    under_utilised = 0
    moderately_utilised = 0
    highly_utilised = 0

    for row in results:

        available = float(row.available_hours or 0)
        occupied = float(row.occupied_hours or 0)

        total_available += available
        total_occupied += occupied

        if available > 0:
            percentage = (occupied / available) * 100
        else:
            percentage = 0

        if percentage < 30:
            under_utilised += 1

        elif percentage <= 60:
            moderately_utilised += 1

        else:
            highly_utilised += 1

    if total_available > 0:
        overall_percentage = round(
            (total_occupied / total_available) * 100,
            2
        )
    else:
        overall_percentage = 0

    return {
        "total_rooms": len(results),
        "total_available_hours": round(total_available, 2),
        "total_occupied_hours": round(total_occupied, 2),
        "overall_utilisation_percentage": overall_percentage,
        "under_utilised_rooms": under_utilised,
        "moderately_utilised_rooms": moderately_utilised,
        "highly_utilised_rooms": highly_utilised
    }

@router.get("/date-wise", deprecated=True)
def date_wise_utilisation(db: Session = Depends(get_db)):

    results = (
        db.query(
            ResourceUtilisation.utilisation_date,
            func.sum(ResourceUtilisation.available_hours).label("total_available_hours"),
            func.sum(ResourceUtilisation.occupied_hours).label("total_occupied_hours")
        )
        .group_by(ResourceUtilisation.utilisation_date)
        .order_by(ResourceUtilisation.utilisation_date)
        .all()
    )

    response = []

    for row in results:
        available = float(row.total_available_hours or 0)
        occupied = float(row.total_occupied_hours or 0)

        if available > 0:
            percentage = round((occupied / available) * 100, 2)
        else:
            percentage = 0

        response.append({
            "date": row.utilisation_date,
            "total_available_hours": available,
            "total_occupied_hours": occupied,
            "utilisation_percentage": percentage
        })

    return response

@router.get("/room-type", deprecated=True)
def room_type_utilisation(db: Session = Depends(get_db)):

    results = (
        db.query(
            Room.room_type,
            func.sum(ResourceUtilisation.available_hours).label("total_available_hours"),
            func.sum(ResourceUtilisation.occupied_hours).label("total_occupied_hours")
        )
        .join(
            ResourceUtilisation,
            Room.id == ResourceUtilisation.room_id
        )
        .group_by(Room.room_type)
        .order_by(Room.room_type)
        .all()
    )

    response = []

    for row in results:

        available = float(row.total_available_hours or 0)
        occupied = float(row.total_occupied_hours or 0)

        if available > 0:
            percentage = round((occupied / available) * 100, 2)
        else:
            percentage = 0

        if percentage < 30:
            category = "Under-utilised"
        elif percentage <= 60:
            category = "Moderately utilised"
        else:
            category = "Highly utilised"

        response.append({
            "room_type": row.room_type,
            "total_available_hours": available,
            "total_occupied_hours": occupied,
            "utilisation_percentage": percentage,
            "category": category
        })

    return response

@router.get("/conflicts")
def detect_schedule_conflicts(db: Session = Depends(get_db)):

    conflicts = []

    schedules = db.query(Schedule).all()

    # -----------------------------------------
    # 1. Room and Faculty Time Conflicts
    # -----------------------------------------

    for i in range(len(schedules)):

        schedule_a = schedules[i]

        for j in range(i + 1, len(schedules)):

            schedule_b = schedules[j]

            # Only compare schedules on the same date
            if schedule_a.schedule_date != schedule_b.schedule_date:
                continue

            # Check time overlap
            time_overlap = (
                schedule_a.start_time < schedule_b.end_time
                and schedule_a.end_time > schedule_b.start_time
            )

            if not time_overlap:
                continue

            # Room conflict
            if schedule_a.room_id == schedule_b.room_id:

                conflicts.append({
                    "conflict_type": "Room Conflict",
                    "schedule_1_id": schedule_a.id,
                    "schedule_2_id": schedule_b.id,
                    "room_id": schedule_a.room_id,
                    "date": schedule_a.schedule_date,
                    "message": (
                        f"Room {schedule_a.room_id} is assigned to "
                        f"multiple schedules at overlapping times."
                    )
                })

            # Faculty conflict
            if schedule_a.faculty_id == schedule_b.faculty_id:

                conflicts.append({
                    "conflict_type": "Faculty Conflict",
                    "schedule_1_id": schedule_a.id,
                    "schedule_2_id": schedule_b.id,
                    "faculty_id": schedule_a.faculty_id,
                    "date": schedule_a.schedule_date,
                    "message": (
                        f"Faculty {schedule_a.faculty_id} is assigned to "
                        f"multiple schedules at overlapping times."
                    )
                })

    # -----------------------------------------
    # 2. Capacity Conflicts
    # -----------------------------------------

    for schedule in schedules:

        room = db.query(Room).filter(
            Room.id == schedule.room_id
        ).first()

        batch = db.query(Batch).filter(
            Batch.id == schedule.batch_id
        ).first()

        if room and batch:

            if batch.student_count > room.capacity:

                conflicts.append({
                    "conflict_type": "Capacity Conflict",
                    "schedule_id": schedule.id,
                    "room_id": room.id,
                    "room_capacity": room.capacity,
                    "batch_id": batch.id,
                    "student_count": batch.student_count,
                    "date": schedule.schedule_date,
                    "message": (
                        f"Batch has {batch.student_count} students but "
                        f"Room capacity is only {room.capacity}."
                    )
                })

    return {
        "total_conflicts": len(conflicts),
        "conflicts": conflicts
    }


@router.get("/export/room-utilisation")
def export_room_utilisation_csv(
    start_date: str | None = None,
    end_date: str | None = None,
    hours_per_day: float = 8.0,
    working_days: str = "0,1,2,3,4",
    holidays: str = "",
    db: Session = Depends(get_db),
    _user=Depends(require_permission("analytics:export")),
):
    data = live_room_utilisation(
        start_date=start_date,
        end_date=end_date,
        hours_per_day=hours_per_day,
        working_days=working_days,
        holidays=holidays,
        db=db,
    )

    output = io.StringIO()
    writer = csv.writer(output)
    from app.core.demo_mode import is_demo_mode
    if is_demo_mode():
        writer.writerow(["DEMO DATA", "Isolated demo database (nielit_smart_centre_demo)"])
    writer.writerow(["Date range", f"{data['start_date']} to {data['end_date']}"])
    writer.writerow(["Hours per day", data["hours_per_day"]])
    writer.writerow(["Working days (0=Mon..6=Sun)", ",".join(str(d) for d in data["working_days"])])
    writer.writerow(["Holidays", ",".join(data["holidays"]) if data["holidays"] else "None"])
    writer.writerow(["Total scheduled hours", data["total_scheduled_hours"]])
    writer.writerow(["Total available hours", data["total_available_hours"]])
    writer.writerow([
        "Weighted overall utilisation %",
        data["overall_utilisation_percentage"] if data["overall_utilisation_percentage"] is not None else "No data",
    ])
    writer.writerow([])

    writer.writerow([
        "Room ID",
        "Room Number",
        "Room Name",
        "Room Type",
        "Scheduled Hours",
        "Available Hours",
        "Utilisation Percentage",
        "Status",
    ])

    for row in data["rooms"]:
        writer.writerow([
            row["room_id"],
            row["room_number"],
            row["room_name"],
            row["room_type"],
            row["scheduled_hours"],
            row["available_hours"],
            row["utilisation_percentage"] if row["utilisation_percentage"] is not None else "No data",
            row["status"],
        ])

    output.seek(0)
    filename = f"room_utilisation_{data['start_date']}_to_{data['end_date']}.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


@router.get("/export/date-wise")
def export_date_wise_utilisation_csv(
    start_date: str | None = None,
    end_date: str | None = None,
    hours_per_day: float = 8.0,
    working_days: str = "0,1,2,3,4",
    holidays: str = "",
    db: Session = Depends(get_db),
    _user=Depends(require_permission("analytics:export")),
):
    from datetime import date as _date, timedelta as _td
    from app.core.room_classification import is_teaching_room

    base = live_room_utilisation(
        start_date=start_date,
        end_date=end_date,
        hours_per_day=hours_per_day,
        working_days=working_days,
        holidays=holidays,
        db=db,
    )
    s_date = _date.fromisoformat(base["start_date"])
    e_date = _date.fromisoformat(base["end_date"])
    wday_set = set(base["working_days"])
    holiday_set = {_date.fromisoformat(h) for h in base["holidays"]}
    teaching_rooms = [r for r in db.query(Room).filter(Room.status != "Inactive").all() if is_teaching_room(r.room_type)]
    teaching_ids = {r.id for r in teaching_rooms}
    avail_per_day = round(len(teaching_rooms) * float(base["hours_per_day"]), 2)

    sched_rows = db.query(Schedule).filter(Schedule.schedule_date >= s_date, Schedule.schedule_date <= e_date).all()
    by_room_date: dict[tuple[int, _date], list[tuple[int, int]]] = {}
    for sc in sched_rows:
        if sc.room_id not in teaching_ids:
            continue
        if (sc.status or "Scheduled").strip().lower() in {"cancelled", "canceled"}:
            continue
        if not sc.start_time or not sc.end_time or sc.end_time <= sc.start_time:
            continue
        s_sec = sc.start_time.hour * 3600 + sc.start_time.minute * 60 + sc.start_time.second
        e_sec = sc.end_time.hour * 3600 + sc.end_time.minute * 60 + sc.end_time.second
        by_room_date.setdefault((sc.room_id, sc.schedule_date), []).append((s_sec, e_sec))

    output = io.StringIO()
    writer = csv.writer(output)
    from app.core.demo_mode import is_demo_mode
    if is_demo_mode():
        writer.writerow(["DEMO DATA", "Isolated demo database (nielit_smart_centre_demo)"])
    writer.writerow(["Date range", f"{base['start_date']} to {base['end_date']}"])
    writer.writerow(["Hours per day", base["hours_per_day"]])
    writer.writerow(["Working days (0=Mon..6=Sun)", ",".join(str(d) for d in base["working_days"])])
    writer.writerow(["Holidays", ",".join(base["holidays"]) if base["holidays"] else "None"])
    writer.writerow([])
    writer.writerow(["Date", "Scheduled Hours", "Available Hours", "Utilisation Percentage"])

    cursor = s_date
    while cursor <= e_date:
        if cursor.weekday() in wday_set and cursor not in holiday_set:
            sched_hrs = round(
                sum(_merge_interval_hours(ivs) for (rid, sd), ivs in by_room_date.items() if sd == cursor),
                2,
            )
            pct = (
                round((sched_hrs / avail_per_day) * 100.0, 2)
                if base["has_data"] and avail_per_day > 0
                else "No data"
            )
            writer.writerow([cursor.isoformat(), sched_hrs, avail_per_day, pct])
        cursor += _td(days=1)

    output.seek(0)
    filename = f"date_wise_utilisation_{base['start_date']}_to_{base['end_date']}.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


def _merge_interval_hours(intervals: list[tuple[int, int]]) -> float:
    """Merge overlapping (start_seconds, end_seconds) intervals and return total hours."""
    if not intervals:
        return 0.0
    sorted_iv = sorted(intervals, key=lambda x: (x[0], x[1]))
    cur_s, cur_e = sorted_iv[0]
    total_sec = 0
    for s, e in sorted_iv[1:]:
        if s <= cur_e:
            cur_e = max(cur_e, e)
        else:
            total_sec += max(0, cur_e - cur_s)
            cur_s, cur_e = s, e
    total_sec += max(0, cur_e - cur_s)
    return round(total_sec / 3600.0, 2)


@router.get("/live-room-utilisation")
def live_room_utilisation(
    start_date: str | None = None,
    end_date: str | None = None,
    hours_per_day: float = 8.0,
    working_days: str = "0,1,2,3,4",
    holidays: str = "",
    db: Session = Depends(get_db),
):
    """
    Live scheduled-hours room utilisation for teaching rooms ONLY.
    - Never uses static resource_utilisation seed rows or hardcoded percentages.
    - Merges overlapping sessions per (room_id, schedule_date) and excludes cancelled ones.
    - Returns status='No data' ONLY when the selected range has zero schedules across ALL teaching rooms.
    - Overall utilisation = total_scheduled_hours / total_available_hours * 100 (weighted, not averaged).
    """
    from datetime import date as _date, datetime as _dt, timedelta as _td, timezone as _tz
    from fastapi import HTTPException
    from app.core.room_classification import is_teaching_room

    try:
        from zoneinfo import ZoneInfo
        ist_tz = ZoneInfo("Asia/Kolkata")
    except Exception:
        ist_tz = _tz(_td(hours=5, minutes=30))

    today_ist = _dt.now(ist_tz).date()

    if start_date and start_date.strip():
        s_date = _date.fromisoformat(start_date.strip())
    else:
        s_date = today_ist - _td(days=today_ist.weekday())

    if end_date and end_date.strip():
        e_date = _date.fromisoformat(end_date.strip())
    else:
        e_date = s_date + _td(days=4)

    if e_date < s_date:
        raise HTTPException(status_code=400, detail="end_date must be on or after start_date.")
    if hours_per_day <= 0 or hours_per_day > 24:
        raise HTTPException(status_code=400, detail="hours_per_day must be between 0 and 24.")

    wday_set = set()
    for part in str(working_days or "").split(","):
        p = part.strip()
        if p.isdigit() and 0 <= int(p) <= 6:
            wday_set.add(int(p))
    if not wday_set:
        wday_set = {0, 1, 2, 3, 4}

    holiday_set = set()
    for part in str(holidays or "").split(","):
        p = part.strip()
        if p:
            try:
                holiday_set.add(_date.fromisoformat(p))
            except ValueError:
                pass

    working_day_count = 0
    cursor = s_date
    while cursor <= e_date:
        if cursor.weekday() in wday_set and cursor not in holiday_set:
            working_day_count += 1
        cursor += _td(days=1)

    avail_per_room = round(working_day_count * float(hours_per_day), 2)

    all_active_rooms = db.query(Room).filter(Room.status != "Inactive").order_by(Room.id.asc()).all()
    teaching_rooms = [r for r in all_active_rooms if is_teaching_room(r.room_type)]
    teaching_ids = {r.id for r in teaching_rooms}

    sched_rows = (
        db.query(Schedule)
        .filter(
            Schedule.schedule_date >= s_date,
            Schedule.schedule_date <= e_date,
        )
        .all()
    )

    intervals_by_room_date: dict[tuple[int, _date], list[tuple[int, int]]] = {}
    valid_sched_count = 0
    for sc in sched_rows:
        if sc.room_id not in teaching_ids:
            continue
        st = (sc.status or "Scheduled").strip().lower()
        if st in {"cancelled", "canceled"}:
            continue
        if not sc.start_time or not sc.end_time or sc.end_time <= sc.start_time:
            continue
        valid_sched_count += 1
        s_sec = sc.start_time.hour * 3600 + sc.start_time.minute * 60 + sc.start_time.second
        e_sec = sc.end_time.hour * 3600 + sc.end_time.minute * 60 + sc.end_time.second
        intervals_by_room_date.setdefault((sc.room_id, sc.schedule_date), []).append((s_sec, e_sec))

    range_has_data = valid_sched_count > 0

    room_results = []
    total_scheduled = 0.0
    total_available = round(avail_per_room * len(teaching_rooms), 2)
    high_load_count = 0
    idle_count = 0

    for room in teaching_rooms:
        scheduled_hrs = 0.0
        planned_hrs = 0.0
        elapsed_hrs = 0.0
        for (rid, sdate), ivs in intervals_by_room_date.items():
            if rid != room.id:
                continue
            merged = _merge_interval_hours(ivs)
            scheduled_hrs += merged
            if sdate > today_ist:
                planned_hrs += merged
            else:
                elapsed_hrs += merged
        scheduled_hrs = round(scheduled_hrs, 2)
        planned_hrs = round(planned_hrs, 2)
        elapsed_hrs = round(elapsed_hrs, 2)
        total_scheduled += scheduled_hrs

        if not range_has_data:
            pct = None
            status_label = "No data"
            rec = None
        else:
            pct = round((scheduled_hrs / avail_per_room) * 100.0, 2) if avail_per_room > 0 else None
            if (room.status or "").strip().lower() == "maintenance":
                status_label = "Maintenance"
                rec = "Room flagged under maintenance."
            elif scheduled_hrs == 0:
                status_label = "Idle"
                idle_count += 1
                rec = "Rule-based: 0 scheduled hours in range; available for batch allocation."
            elif pct is not None and pct >= 85:
                status_label = "High"
                high_load_count += 1
                rec = "Rule-based: >=85% scheduled; consider shifting a slot to an idle room."
            elif planned_hrs > 0 and elapsed_hrs == 0:
                status_label = "Planned"
                rec = "Rule-based: future scheduled sessions only (Planned)."
            else:
                status_label = "Normal"
                rec = "Rule-based: within normal scheduled range."

        room_results.append({
            "room_id": room.id,
            "room_number": room.room_number,
            "room_name": room.room_name,
            "room_type": room.room_type,
            "capacity": room.capacity,
            "available_hours": avail_per_room,
            "scheduled_hours": scheduled_hrs,
            "planned_hours": planned_hrs,
            "elapsed_hours": elapsed_hrs,
            "is_planned": planned_hrs > 0 and elapsed_hrs == 0,
            "utilisation_percentage": pct,
            "status": status_label,
            "recommendation": rec,
        })

    total_scheduled = round(total_scheduled, 2)
    overall_pct = (
        round((total_scheduled / total_available) * 100.0, 2)
        if range_has_data and total_available > 0
        else None
    )

    return {
        "timezone": "Asia/Kolkata",
        "start_date": s_date.isoformat(),
        "end_date": e_date.isoformat(),
        "working_days": sorted(wday_set),
        "working_day_count": working_day_count,
        "hours_per_day": float(hours_per_day),
        "holidays": sorted(h.isoformat() for h in holiday_set),
        "has_data": range_has_data,
        "total_rooms": len(teaching_rooms),
        "total_available_hours": total_available,
        "total_scheduled_hours": total_scheduled,
        "overall_utilisation_percentage": overall_pct,
        "high_load_rooms": high_load_count if range_has_data else None,
        "idle_rooms": idle_count if range_has_data else None,
        "rooms": room_results,
    }


from pydantic import BaseModel, Field
from typing import Literal, Optional


class WhatIfRequest(BaseModel):
    scenario: Literal["batch_expansion", "infrastructure_expansion", "room_outage"] = "batch_expansion"
    start_date: str = "2026-12-01"
    end_date: str = "2026-12-07"
    hours_per_day: float = Field(default=8.0, gt=0, le=24)
    working_days: str = "0,1,2,3,4"
    holidays: str = ""
    # Batch expansion parameters
    new_batches: int = Field(default=1, ge=1, le=50)
    batch_size: int = Field(default=30, ge=1, le=500)
    lab_hours_per_batch_per_week: float = Field(default=6.0, ge=0, le=80)
    theory_hours_per_batch_per_week: float = Field(default=4.0, ge=0, le=80)
    duration_weeks: int = Field(default=4, ge=1, le=52)
    weekly_teaching_limit_per_faculty: float = Field(default=16.0, gt=0, le=80)
    sessions_per_week: int = Field(default=3, ge=1, le=14)
    hours_per_session: float = Field(default=2.0, gt=0, le=12)
    required_room_type: str = "Computer Lab"
    # Optional existing-batch + faculty parameters for clash-checked Batch Expansion
    batch_id: Optional[int] = None
    faculty_id: Optional[int] = None
    daily_start_time: str = "09:00"
    daily_end_time: str = "17:00"
    # Hypothetical room parameters (scenario only — never written to DB)
    new_room_capacity: int = Field(default=30, ge=1, le=500)
    new_room_type: str = "Computer Lab"
    new_lab_hours_per_day: float = Field(default=8.0, gt=0, le=24)
    hours_per_batch_per_week: float = Field(default=6.0, gt=0, le=80)
    # Outage parameter
    outage_room_id: Optional[int] = None


@router.post("/what-if")
def run_what_if_simulation(
    payload: WhatIfRequest,
    db: Session = Depends(get_db),
    _user=Depends(require_permission("analytics:export")),
):
    """
    Strictly read-only What-If capacity & timetable-clash scenario engine.
    - Never writes to, modifies, or deletes any database record.
    - Uses live_room_utilisation() as its exact baseline.
    - No invented minimum deficit; reports exact calculated surplus or shortfall.
    """
    from datetime import date as _date, timedelta as _td
    from app.core.room_classification import is_teaching_room

    baseline = live_room_utilisation(
        start_date=payload.start_date,
        end_date=payload.end_date,
        hours_per_day=payload.hours_per_day,
        working_days=payload.working_days,
        holidays=payload.holidays,
        db=db,
    )

    if not baseline["has_data"] and not (
        payload.scenario == "batch_expansion"
        and payload.batch_id is not None
        and payload.faculty_id is not None
    ):
        return {
            "label": "Simulation",
            "status": "Not enough data",
            "scenario": payload.scenario,
            "baseline": baseline,
            "message": "Not enough data — no timetable scheduled in the selected date range.",
            "can_place_in_free_slots": None,
            "surplus_or_shortfall_hours": None,
            "not_checked": ["faculty subject expertise and time clashes", "equipment and software"],
            "assumptions": {
                "hours_per_day": baseline["hours_per_day"],
                "working_days": baseline["working_days"],
                "holidays": baseline["holidays"],
                "engine": "Rule-based read-only estimate (no database writes)",
            },
        }

    s_date = _date.fromisoformat(baseline["start_date"])
    e_date = _date.fromisoformat(baseline["end_date"])
    wday_set = set(baseline["working_days"])
    holiday_set = {_date.fromisoformat(h) for h in baseline["holidays"]}
    if baseline["working_day_count"] <= 0 or len(wday_set) == 0:
        return {
            "label": "Simulation",
            "status": "Not enough data",
            "scenario": payload.scenario,
            "baseline": baseline,
            "message": "Not enough data — selected date range has 0 non-holiday working days.",
            "can_place_in_free_slots": None,
            "surplus_or_shortfall_hours": None,
            "not_checked": ["faculty subject expertise and time clashes", "equipment and software"],
            "assumptions": {
                "hours_per_day": baseline["hours_per_day"],
                "working_days": baseline["working_days"],
                "holidays": baseline["holidays"],
                "engine": "Rule-based read-only estimate (no database writes)",
            },
        }

    all_rooms = db.query(Room).filter(Room.status != "Inactive").all()
    teaching_rooms = [r for r in all_rooms if is_teaching_room(r.room_type)]
    teaching_ids = {r.id for r in teaching_rooms}

    sched_rows = db.query(Schedule).filter(Schedule.schedule_date >= s_date, Schedule.schedule_date <= e_date).all()
    by_room_date: dict[tuple[int, _date], list[tuple[int, int]]] = {}
    by_faculty_date: dict[tuple[int, _date], list[tuple[int, int]]] = {}
    for sc in sched_rows:
        if sc.room_id not in teaching_ids:
            continue
        if (sc.status or "Scheduled").strip().lower() in {"cancelled", "canceled"}:
            continue
        if not sc.start_time or not sc.end_time or sc.end_time <= sc.start_time:
            continue
        # Only count schedules on non-holiday working days for weekly averages
        if sc.schedule_date.weekday() not in wday_set or sc.schedule_date in holiday_set:
            continue
        s_sec = sc.start_time.hour * 3600 + sc.start_time.minute * 60 + sc.start_time.second
        e_sec = sc.end_time.hour * 3600 + sc.end_time.minute * 60 + sc.end_time.second
        by_room_date.setdefault((sc.room_id, sc.schedule_date), []).append((s_sec, e_sec))
        if sc.faculty_id is not None:
            by_faculty_date.setdefault((sc.faculty_id, sc.schedule_date), []).append((s_sec, e_sec))

    # Exact weeks ratio using non-holiday working days
    weeks = baseline["working_day_count"] / len(wday_set)

    # Helper: per-faculty spare hours (overload never cancels another person's spare time)
    def _compute_faculty_spare():
        from app.core.scheduling_rules import is_faculty_available
        all_fac = db.query(Faculty).all()
        avail_fac = [f for f in all_fac if is_faculty_available(f)]
        limit = float(payload.weekly_teaching_limit_per_faculty)
        per_fac_spare: list[float] = []
        overloaded_count = 0
        total_own_wk = 0.0
        for f in avail_fac:
            f_hours = sum(
                _merge_interval_hours(ivs)
                for (fid, _sd), ivs in by_faculty_date.items()
                if fid == f.id
            )
            own_wk = f_hours / weeks
            total_own_wk += own_wk
            if own_wk > limit:
                overloaded_count += 1
            per_fac_spare.append(max(0.0, limit - own_wk))
        return {
            "available_faculty_count": len(avail_fac),
            "total_own_hours_wk": round(total_own_wk, 2),
            "spare_faculty_hours_wk": round(sum(per_fac_spare), 2),
            "overloaded_faculty_count": overloaded_count,
            "weekly_limit_per_faculty": limit,
        }

    if payload.scenario == "batch_expansion":
        # When an existing batch and assigned faculty are provided, run full faculty
        # availability + batch/room/faculty clash checks within the daily window.
        if payload.batch_id is not None and payload.faculty_id is not None:
            from app.core.scheduling_rules import resolve_required_room_types
            from app.routers.what_if_apply import (
                _build_slot_plan,
                _validate_core_entities,
                _validate_date_and_window,
            )

            batch, course, faculty = _validate_core_entities(db, payload.batch_id, payload.faculty_id)
            s_w, e_w, d_start, d_end, wdays_list, hset = _validate_date_and_window(
                batch,
                baseline["start_date"],
                baseline["end_date"],
                payload.daily_start_time,
                payload.daily_end_time,
                payload.hours_per_session,
                payload.working_days,
                payload.holidays,
                enforce_exact_batch_bounds=False,
            )
            avail_room_types = {r.room_type for r in teaching_rooms if r.room_type}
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
                s_date=s_w,
                e_date=e_w,
                d_start=d_start,
                d_end=d_end,
                sessions_per_week=payload.sessions_per_week,
                hours_per_session=payload.hours_per_session,
                wdays=wdays_list,
                holiday_set=hset,
                matched_room_types=mapping["matched_room_types"],
            )
            needed_slots = len(proposed) + shortfall
            can_place = shortfall == 0 and len(proposed) > 0
            return {
                "label": "Simulation",
                "status": "Feasible" if can_place else "Shortfall",
                "scenario": payload.scenario,
                "baseline": baseline,
                "effective_date_range": eff_range,
                "batch_id": batch.id,
                "faculty_id": faculty.id,
                "room_type_mapping": mapping,
                "matching_rooms_count": len({p["room_id"] for p in proposed}),
                "matching_rooms": sorted({p["room_number"] for p in proposed}),
                "available_slot_count": len(proposed),
                "needed_slot_count": needed_slots,
                "required_hours": round(needed_slots * payload.hours_per_session, 2),
                "surplus_or_shortfall_hours": round(-shortfall * payload.hours_per_session, 2),
                "can_place_in_free_slots": can_place,
                "proposed_classes": proposed,
                "not_checked": ["equipment and software"],
                "faculty_checked": True,
                "message": (
                    f"Faculty & clash-checked simulation ({eff_range}): "
                    f"{len(proposed)} of {needed_slots} session(s) placed for {batch.batch_code} "
                    f"with {faculty.full_name} ({mapping['mapping_explanation']})."
                ),
                "assumptions": {
                    "hours_per_day": baseline["hours_per_day"],
                    "daily_window": f"{payload.daily_start_time}-{payload.daily_end_time}",
                    "working_days": baseline["working_days"],
                    "holidays": baseline["holidays"],
                    "not_checked": ["equipment and software"],
                    "engine": "Rule-based faculty & clash-checked read-only simulation",
                },
            }

        import math
        from fastapi import HTTPException
        from app.core.scheduling_rules import resolve_required_room_types

        lab_hrs_batch_wk = float(payload.lab_hours_per_batch_per_week)
        theory_hrs_batch_wk = float(payload.theory_hours_per_batch_per_week)
        if lab_hrs_batch_wk == 0 and theory_hrs_batch_wk == 0:
            raise HTTPException(
                status_code=400,
                detail="Both lab hours and theory hours per batch cannot be zero. Enter at least one positive value.",
            )

        added_students = payload.new_batches * payload.batch_size
        lab_hours_wk = round(payload.new_batches * lab_hrs_batch_wk, 2)
        theory_hours_wk = round(payload.new_batches * theory_hrs_batch_wk, 2)
        total_hours_wk = round(lab_hours_wk + theory_hours_wk, 2)
        total_lab_hours = round(lab_hours_wk * payload.duration_weeks, 2)
        total_theory_hours = round(theory_hours_wk * payload.duration_weeks, 2)

        hrs_per_day = float(baseline["hours_per_day"])
        wdays_per_wk = len(wday_set)
        room_hours_per_wk = hrs_per_day * wdays_per_wk
        slots_per_day = int(hrs_per_day // payload.hours_per_session)
        slots_per_room_wk = slots_per_day * wdays_per_wk

        def _pool_metrics(pool_rooms: list, needed_hours_wk: float) -> dict:
            if needed_hours_wk <= 0:
                return {
                    "rooms_count": len(pool_rooms),
                    "rooms": [r.room_number for r in pool_rooms],
                    "free_hours_wk": 0.0,
                    "needed_hours_wk": 0.0,
                    "deficit_hours_wk": 0.0,
                    "free_slots_wk": 0,
                    "needed_slots_wk": 0,
                    "deficit_slots_wk": 0,
                    "needed_extra_rooms": 0,
                    "reason": None,
                }
            needed_slots_per_batch_wk = math.ceil((needed_hours_wk / payload.new_batches) / payload.hours_per_session)
            needed_slots_wk = payload.new_batches * needed_slots_per_batch_wk
            if not pool_rooms:
                extra_by_hr = math.ceil(needed_hours_wk / room_hours_per_wk) if room_hours_per_wk > 0 else 1
                extra_by_slot = math.ceil(needed_slots_wk / slots_per_room_wk) if slots_per_room_wk > 0 else 1
                return {
                    "rooms_count": 0,
                    "rooms": [],
                    "free_hours_wk": 0.0,
                    "needed_hours_wk": round(needed_hours_wk, 2),
                    "deficit_hours_wk": round(needed_hours_wk, 2),
                    "free_slots_wk": 0,
                    "needed_slots_wk": needed_slots_wk,
                    "deficit_slots_wk": needed_slots_wk,
                    "needed_extra_rooms": max(1, extra_by_hr, extra_by_slot),
                    "reason": f"No active matching room with capacity >= {payload.batch_size}",
                }
            pool_ids = {r.id for r in pool_rooms}
            pool_avail_total = len(pool_rooms) * baseline["working_day_count"] * hrs_per_day
            pool_sched_total = sum(
                _merge_interval_hours(ivs) for (rid, _sd), ivs in by_room_date.items() if rid in pool_ids
            )
            free_hours_wk = round(max(0.0, (pool_avail_total - pool_sched_total) / weeks), 2)
            deficit_hours_wk = round(max(0.0, needed_hours_wk - free_hours_wk), 2)

            free_slots_total = 0
            cursor = s_date
            while cursor <= e_date:
                if cursor.weekday() in wday_set and cursor not in holiday_set:
                    for rm in pool_rooms:
                        used = _merge_interval_hours(by_room_date.get((rm.id, cursor), []))
                        free_day = max(0.0, hrs_per_day - used)
                        free_slots_total += int(free_day // payload.hours_per_session)
                cursor += _td(days=1)
            free_slots_wk = round(free_slots_total / weeks, 2)
            deficit_slots_wk = round(max(0.0, needed_slots_wk - free_slots_wk), 2)

            extra_by_hr = math.ceil(deficit_hours_wk / room_hours_per_wk) if (deficit_hours_wk > 0 and room_hours_per_wk > 0) else 0
            extra_by_slot = math.ceil(deficit_slots_wk / slots_per_room_wk) if (deficit_slots_wk > 0 and slots_per_room_wk > 0) else 0
            extra_rooms = max(extra_by_hr, extra_by_slot)
            reason = None
            if slots_per_room_wk == 0 and needed_slots_wk > 0:
                extra_rooms = max(1, extra_rooms)
                reason = f"Session length ({payload.hours_per_session} hrs) exceeds hours_per_day ({hrs_per_day} hrs)"
            elif extra_rooms > 0:
                if extra_by_slot > extra_by_hr:
                    reason = f"Free contiguous slot shortfall: {deficit_slots_wk} slot(s)/wk short ({free_slots_wk} free vs {needed_slots_wk} needed)"
                else:
                    reason = f"Hour shortfall: {deficit_hours_wk} hrs/wk short ({free_hours_wk} free vs {needed_hours_wk} needed)"
            return {
                "rooms_count": len(pool_rooms),
                "rooms": [r.room_number for r in pool_rooms],
                "free_hours_wk": free_hours_wk,
                "needed_hours_wk": round(needed_hours_wk, 2),
                "deficit_hours_wk": deficit_hours_wk,
                "free_slots_wk": free_slots_wk,
                "needed_slots_wk": needed_slots_wk,
                "deficit_slots_wk": deficit_slots_wk,
                "needed_extra_rooms": extra_rooms,
                "reason": reason,
            }

        # Strict lab room type matching (never pool Computer, IoT, and Drone labs)
        avail_room_types = {r.room_type for r in teaching_rooms if r.room_type}
        if lab_hours_wk > 0:
            lab_mapping = resolve_required_room_types(None, payload.required_room_type, avail_room_types)
            lab_types_set = set(lab_mapping["matched_room_types"])
            lab_rooms = [
                r for r in teaching_rooms
                if r.room_type in lab_types_set and int(r.capacity or 0) >= payload.batch_size
            ]
        else:
            lab_mapping = {"mapping_explanation": "No lab hours requested", "matched_room_types": []}
            lab_rooms = []

        classroom_rooms = [
            r for r in teaching_rooms
            if (r.room_type or "").strip().lower() == "classroom"
            and int(r.capacity or 0) >= payload.batch_size
        ]

        lab_metrics = _pool_metrics(lab_rooms, lab_hours_wk)
        classroom_metrics = _pool_metrics(classroom_rooms, theory_hours_wk)

        fac = _compute_faculty_spare()
        fac_deficit_wk = round(max(0.0, total_hours_wk - fac["spare_faculty_hours_wk"]), 2)
        faculty_needed = math.ceil(fac_deficit_wk / fac["weekly_limit_per_faculty"]) if fac_deficit_wk > 0 else 0
        if fac["available_faculty_count"] == 0 and total_hours_wk > 0:
            faculty_needed = max(1, math.ceil(total_hours_wk / fac["weekly_limit_per_faculty"]))

        limiting_resources: list[dict] = []
        if faculty_needed > 0:
            limiting_resources.append({
                "resource": "Faculty",
                "needed": faculty_needed,
                "reason": (
                    f"No available faculty found in database"
                    if fac["available_faculty_count"] == 0
                    else f"Faculty spare hours short by {fac_deficit_wk} hrs/wk ({fac['spare_faculty_hours_wk']} spare vs {total_hours_wk} needed)"
                ),
            })
        if lab_metrics["needed_extra_rooms"] > 0:
            limiting_resources.append({
                "resource": f"Labs ({payload.required_room_type})",
                "needed": lab_metrics["needed_extra_rooms"],
                "reason": lab_metrics["reason"],
            })
        if classroom_metrics["needed_extra_rooms"] > 0:
            limiting_resources.append({
                "resource": "Classrooms",
                "needed": classroom_metrics["needed_extra_rooms"],
                "reason": classroom_metrics["reason"],
            })

        verdict = "SUFFICIENT" if not limiting_resources else "INSUFFICIENT"
        primary_limiting = limiting_resources[0]["resource"] if limiting_resources else None
        not_checked_list = ["faculty subject expertise and time clashes", "equipment and software"]

        formulas = {
            "added_students": f"{payload.new_batches} × {payload.batch_size} = {added_students}",
            "lab_hours_weekly": f"{payload.new_batches} × {lab_hrs_batch_wk} = {lab_hours_wk} hrs/wk ({total_lab_hours} hrs over {payload.duration_weeks} wks)",
            "theory_hours_weekly": f"{payload.new_batches} × {theory_hrs_batch_wk} = {theory_hours_wk} hrs/wk ({total_theory_hours} hrs over {payload.duration_weeks} wks)",
            "weeks_in_range": f"{baseline['working_day_count']} working days / {wdays_per_wk} days per wk = {round(weeks, 2)} wks",
            "spare_faculty_hours_wk": f"sum(max(0, {fac['weekly_limit_per_faculty']} - own_hours_wk)) across {fac['available_faculty_count']} available faculty = {fac['spare_faculty_hours_wk']} hrs/wk",
            "faculty_needed": f"ceil(max(0, {total_hours_wk} - {fac['spare_faculty_hours_wk']}) / {fac['weekly_limit_per_faculty']}) = {faculty_needed}",
            "labs_needed": f"max(hour_need, slot_need) for {payload.required_room_type} = {lab_metrics['needed_extra_rooms']}",
            "classrooms_needed": f"max(hour_need, slot_need) for Classroom = {classroom_metrics['needed_extra_rooms']}",
        }

        return {
            "label": "Simulation",
            "status": verdict,
            "verdict": verdict,
            "scenario": payload.scenario,
            "baseline": baseline,
            "added_students": added_students,
            "lab_hours_weekly": lab_hours_wk,
            "theory_hours_weekly": theory_hours_wk,
            "total_lab_hours": total_lab_hours,
            "total_theory_hours": total_theory_hours,
            "total_hours_weekly": total_hours_wk,
            "duration_weeks": payload.duration_weeks,
            "faculty": fac,
            "faculty_needed": faculty_needed,
            "labs": lab_metrics,
            "labs_needed": lab_metrics["needed_extra_rooms"],
            "classrooms": classroom_metrics,
            "classrooms_needed": classroom_metrics["needed_extra_rooms"],
            "room_type_mapping": lab_mapping,
            "limiting_resources": limiting_resources,
            "primary_limiting_resource": primary_limiting,
            # Legacy compatibility fields
            "matching_rooms_count": lab_metrics["rooms_count"],
            "matching_rooms": lab_metrics["rooms"],
            "free_hours": lab_metrics["free_hours_wk"],
            "required_hours": total_lab_hours,
            "surplus_or_shortfall_hours": round(lab_metrics["free_hours_wk"] - lab_hours_wk, 2),
            "available_slot_count": lab_metrics["free_slots_wk"],
            "needed_slot_count": lab_metrics["needed_slots_wk"],
            "can_place_in_free_slots": verdict == "SUFFICIENT",
            "not_checked": not_checked_list,
            "formulas": formulas,
            "message": (
                f"{verdict}: +{added_students} students ({lab_hours_wk} lab + {theory_hours_wk} theory hrs/wk for {payload.duration_weeks} wks). "
                + (
                    "Existing spare faculty, labs, and classrooms cover the load."
                    if verdict == "SUFFICIENT"
                    else f"Limiting: {', '.join(x['resource'] for x in limiting_resources)}."
                )
            ),
            "assumptions": {
                "hours_per_day": hrs_per_day,
                "hours_per_session": payload.hours_per_session,
                "working_days": baseline["working_days"],
                "holidays": baseline["holidays"],
                "weeks_in_range": round(weeks, 2),
                "required_room_type": payload.required_room_type,
                "weekly_teaching_limit_per_faculty": fac["weekly_limit_per_faculty"],
                "not_checked": not_checked_list,
                "engine": "Rule-based read-only estimate (no database writes)",
            },
        }

    if payload.scenario == "infrastructure_expansion":
        import math
        from fastapi import HTTPException
        if not (payload.new_room_type or "").strip() or not is_teaching_room(payload.new_room_type):
            raise HTTPException(
                status_code=400,
                detail=f"new_room_type '{payload.new_room_type}' must be a valid teaching room type.",
            )
        wdays_per_wk = len(wday_set)
        new_hrs_day = float(payload.new_lab_hours_per_day)
        hrs_per_sess = float(payload.hours_per_session)
        hrs_batch_wk = float(payload.hours_per_batch_per_week)

        added_weekly_hours = round(new_hrs_day * wdays_per_wk, 2)
        added_avail = round(baseline["working_day_count"] * new_hrs_day, 2)
        new_total_avail = round(baseline["total_available_hours"] + added_avail, 2)
        util_before = baseline["overall_utilisation_percentage"]
        util_after_empty = round((baseline["total_scheduled_hours"] / new_total_avail) * 100.0, 2) if new_total_avail > 0 else 0.0

        # Whole sessions that fit in one day (not raw total hours divided by batch hours)
        whole_sessions_per_day = int(new_hrs_day // hrs_per_sess)
        whole_sessions_per_week = whole_sessions_per_day * wdays_per_wk
        sessions_per_batch_wk = max(1, math.ceil(hrs_batch_wk / hrs_per_sess))
        batches_by_room = whole_sessions_per_week // sessions_per_batch_wk

        fac = _compute_faculty_spare()
        batches_by_faculty = int(fac["spare_faculty_hours_wk"] // hrs_batch_wk) if hrs_batch_wk > 0 else 0
        extra_batches_fit = min(batches_by_room, batches_by_faculty)
        if batches_by_room < batches_by_faculty:
            limiting_factor = "Room whole sessions"
        elif batches_by_faculty < batches_by_room:
            limiting_factor = "Faculty spare hours"
        else:
            limiting_factor = "Both equally"

        added_load_from_batches_range = round(extra_batches_fit * hrs_batch_wk * weeks, 2)
        new_sched_with_batches = round(baseline["total_scheduled_hours"] + added_load_from_batches_range, 2)
        util_after_filled = round((new_sched_with_batches / new_total_avail) * 100.0, 2) if new_total_avail > 0 else 0.0

        not_checked_list = ["faculty subject expertise and time clashes", "equipment and software"]
        formulas = {
            "added_weekly_hours": f"{new_hrs_day} hrs/day × {wdays_per_wk} working days = {added_weekly_hours} hrs/wk",
            "whole_sessions_per_week": f"floor({new_hrs_day} / {hrs_per_sess}) × {wdays_per_wk} = {whole_sessions_per_week} sessions/wk",
            "sessions_per_batch_wk": f"ceil({hrs_batch_wk} / {hrs_per_sess}) = {sessions_per_batch_wk} sessions/batch/wk",
            "batches_by_room": f"floor({whole_sessions_per_week} / {sessions_per_batch_wk}) = {batches_by_room}",
            "spare_faculty_hours_wk": f"sum(max(0, {fac['weekly_limit_per_faculty']} - own_hours_wk)) = {fac['spare_faculty_hours_wk']} hrs/wk",
            "batches_by_faculty": f"floor({fac['spare_faculty_hours_wk']} / {hrs_batch_wk}) = {batches_by_faculty}",
            "extra_batches_fit": f"min({batches_by_room}, {batches_by_faculty}) = {extra_batches_fit}",
            "util_after_empty_lab": f"{baseline['total_scheduled_hours']} / {new_total_avail} × 100 = {util_after_empty}%",
            "util_after_with_extra_batches": f"{new_sched_with_batches} / {new_total_avail} × 100 = {util_after_filled}%",
        }

        return {
            "label": "Simulation",
            "status": "Projected",
            "scenario": payload.scenario,
            "baseline": baseline,
            "added_capacity_seats": payload.new_room_capacity,
            "added_weekly_hours": added_weekly_hours,
            "added_available_hours": added_avail,
            "projected_total_available_hours": new_total_avail,
            "utilisation_before_percentage": util_before,
            "projected_overall_utilisation_percentage": util_after_empty,
            "utilisation_after_empty_lab_percentage": util_after_empty,
            "utilisation_after_with_extra_batches_percentage": util_after_filled,
            "whole_sessions_per_day": whole_sessions_per_day,
            "whole_sessions_per_week": whole_sessions_per_week,
            "sessions_per_batch_per_week": sessions_per_batch_wk,
            "batches_by_room": batches_by_room,
            "batches_by_faculty": batches_by_faculty,
            "extra_batches_fit": extra_batches_fit,
            "limiting_factor": limiting_factor,
            "faculty": fac,
            "surplus_or_shortfall_hours": round(new_total_avail - baseline["total_scheduled_hours"], 2),
            "not_checked": not_checked_list,
            "formulas": formulas,
            "message": (
                f"Adding a {payload.new_room_capacity}-seat {payload.new_room_type} (+{added_weekly_hours} hrs/wk): "
                f"utilisation {util_before}% → {util_after_empty}% (empty) / {util_after_filled}% (with {extra_batches_fit} extra batch(es); limited by {limiting_factor})."
            ),
            "assumptions": {
                "hours_per_day": new_hrs_day,
                "hours_per_session": hrs_per_sess,
                "hours_per_batch_per_week": hrs_batch_wk,
                "working_days": baseline["working_days"],
                "holidays": baseline["holidays"],
                "weeks_in_range": round(weeks, 2),
                "weekly_teaching_limit_per_faculty": fac["weekly_limit_per_faculty"],
                "not_checked": not_checked_list,
                "engine": "Rule-based read-only estimate (scenario only, no database writes)",
            },
        }

    # room_outage: real clash check against scheduled sessions
    if not payload.outage_room_id:
        return {
            "label": "Simulation",
            "status": "Not supported yet",
            "scenario": payload.scenario,
            "baseline": baseline,
            "message": "Select a specific room to evaluate timetable clash impact for an outage.",
            "assumptions": {
                "engine": "Rule-based read-only estimate (no database writes)",
            },
        }

    target_room = next((r for r in teaching_rooms if r.id == payload.outage_room_id), None)
    if target_room is None:
        return {
            "label": "Simulation",
            "status": "Not supported yet",
            "scenario": payload.scenario,
            "baseline": baseline,
            "message": "Selected room is not an active teaching room.",
            "assumptions": {"engine": "Rule-based read-only estimate (no database writes)"},
        }

    # Filter impacted sessions to active working days & non-holidays only.
    impacted = [
        sc for sc in sched_rows
        if sc.room_id == target_room.id
        and (sc.status or "Scheduled").strip().lower() not in {"cancelled", "canceled"}
        and sc.schedule_date.weekday() in wday_set
        and sc.schedule_date not in holiday_set
    ]

    # Mutable copy so each proposed relocation marks its slot as TAKEN (prevents double-booking).
    working_slots: dict[tuple[int, _date], list[tuple[int, int]]] = {
        k: list(v) for k, v in by_room_date.items()
    }
    batch_size_map = {b.id: b.student_count for b in db.query(Batch).all()}
    target_type = (target_room.room_type or "").strip().lower()

    # Track faculty schedules across all rooms to detect cross-room clashes.
    faculty_slots: dict[tuple[int, _date], list[tuple[int, int, int]]] = {}
    for sc in sched_rows:
        if (sc.status or "Scheduled").strip().lower() in {"cancelled", "canceled"}:
            continue
        if sc.faculty_id is None or not sc.start_time or not sc.end_time:
            continue
        s_s = sc.start_time.hour * 3600 + sc.start_time.minute * 60 + sc.start_time.second
        e_s = sc.end_time.hour * 3600 + sc.end_time.minute * 60 + sc.end_time.second
        faculty_slots.setdefault((sc.faculty_id, sc.schedule_date), []).append((sc.id, s_s, e_s))

    clash_free_alternatives = 0
    unrelocatable_details = []
    capacity_notes = []

    for sc in impacted:
        s_sec = sc.start_time.hour * 3600 + sc.start_time.minute * 60 + sc.start_time.second
        e_sec = sc.end_time.hour * 3600 + sc.end_time.minute * 60 + sc.end_time.second

        b_count = batch_size_map.get(sc.batch_id) if sc.batch_id is not None else None
        if b_count is not None and int(b_count) > 0:
            required_cap = int(b_count)
            cap_source = f"batch ({required_cap} students)"
        else:
            required_cap = int(target_room.capacity or 0)
            cap_source = f"closed room capacity ({required_cap}; batch count unknown)"
            capacity_notes.append(f"Schedule #{sc.id}: batch student count unknown, used closed room capacity {required_cap}.")

        # Check faculty clash against other active sessions at the same time
        has_faculty_clash = False
        if sc.faculty_id is not None:
            for other_id, os_s, oe_s in faculty_slots.get((sc.faculty_id, sc.schedule_date), []):
                if other_id != sc.id and not (e_sec <= os_s or s_sec >= oe_s):
                    has_faculty_clash = True
                    break

        if has_faculty_clash:
            unrelocatable_details.append({
                "schedule_id": sc.id,
                "date": sc.schedule_date.isoformat(),
                "start_time": sc.start_time.strftime("%H:%M"),
                "end_time": sc.end_time.strftime("%H:%M"),
                "required_capacity": required_cap,
                "capacity_source": cap_source,
                "reason": "Faculty has an overlapping class at this time.",
            })
            continue

        chosen_alt = None
        for alt in teaching_rooms:
            if alt.id == target_room.id:
                continue
            if (alt.room_type or "").strip().lower() != target_type:
                continue
            if int(alt.capacity or 0) < required_cap:
                continue
            ivs = working_slots.get((alt.id, sc.schedule_date), [])
            if all(e_sec <= a or s_sec >= b for a, b in ivs):
                chosen_alt = alt
                break

        if chosen_alt is not None:
            # Reserve this proposed slot so another relocated class cannot take it.
            working_slots.setdefault((chosen_alt.id, sc.schedule_date), []).append((s_sec, e_sec))
            clash_free_alternatives += 1
        else:
            unrelocatable_details.append({
                "schedule_id": sc.id,
                "date": sc.schedule_date.isoformat(),
                "start_time": sc.start_time.strftime("%H:%M"),
                "end_time": sc.end_time.strftime("%H:%M"),
                "required_capacity": required_cap,
                "capacity_source": cap_source,
                "reason": (
                    f"No free {target_room.room_type} room with capacity >= {required_cap} "
                    f"available at this time (after reserving earlier relocations)."
                ),
            })

    return {
        "label": "Simulation",
        "status": "Evaluated",
        "scenario": payload.scenario,
        "baseline": baseline,
        "outage_room": target_room.room_number,
        "impacted_sessions": len(impacted),
        "relocatable_without_clash": clash_free_alternatives,
        "unrelocatable_sessions": len(unrelocatable_details),
        "unrelocatable_details": unrelocatable_details,
        "capacity_notes": capacity_notes,
        "not_checked": ["equipment and software"],
        "message": (
            f"Outage on {target_room.room_number} impacts {len(impacted)} working-day session(s); "
            f"{clash_free_alternatives} can relocate without room/faculty clash."
        ),
        "assumptions": {
            "hours_per_day": baseline["hours_per_day"],
            "working_days": baseline["working_days"],
            "holidays": baseline["holidays"],
            "not_checked": ["equipment and software"],
            "engine": "Rule-based clash check (no database writes)",
        },
    }




