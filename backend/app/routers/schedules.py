from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.deps import require_admin
from app.core.room_classification import is_teaching_room
from app.core.scheduling_rules import acquire_schedule_lock
from app.database import get_db
from app.models.database_models import (
    Schedule,
    Room,
    Batch,
    Faculty
)
from app.schemas.schedule_schema import (
    ScheduleCreate,
    ScheduleUpdate
)
from pydantic import BaseModel, Field


class ScheduleBulkCreate(BaseModel):
    items: list[ScheduleCreate] = Field(min_length=1, max_length=200)


router = APIRouter(
    prefix="/schedules",
    tags=["Schedules"]
)


def _check_schedule_conflicts(
    db: Session,
    *,
    schedule_date,
    start_time,
    end_time,
    room_id: int,
    faculty_id: int,
    batch_id: int,
    status: str = "Scheduled",
    exclude_id: int | None = None,
):
    if (status or "Scheduled").strip().lower() in {"cancelled", "canceled"}:
        return

    query = db.query(Schedule).filter(
        Schedule.schedule_date == schedule_date,
        Schedule.start_time < end_time,
        Schedule.end_time > start_time,
    )
    if exclude_id is not None:
        query = query.filter(Schedule.id != exclude_id)

    for existing in query.all():
        if (existing.status or "Scheduled").strip().lower() in {"cancelled", "canceled"}:
            continue

        if existing.room_id == room_id:
            raise HTTPException(
                status_code=400,
                detail=f"Room conflict: Room {room_id} is already scheduled during this time.",
            )

        if existing.faculty_id is not None and existing.faculty_id == faculty_id:
            raise HTTPException(
                status_code=400,
                detail=f"Faculty conflict: Faculty {faculty_id} is already scheduled during this time.",
            )

        if existing.batch_id is not None and existing.batch_id == batch_id:
            raise HTTPException(
                status_code=400,
                detail=f"Batch conflict: Batch {batch_id} is already scheduled during this time.",
            )


# -----------------------------------------
# GET ALL SCHEDULES
# -----------------------------------------

@router.get("/")
def get_schedules(
    db: Session = Depends(get_db)
):

    schedules = db.query(Schedule).all()

    return schedules


# -----------------------------------------
# GET SCHEDULE BY ID
# -----------------------------------------

@router.get("/{schedule_id}")
def get_schedule(
    schedule_id: int,
    db: Session = Depends(get_db)
):

    schedule = db.query(Schedule).filter(
        Schedule.id == schedule_id
    ).first()

    if not schedule:
        raise HTTPException(
            status_code=404,
            detail="Schedule not found"
        )

    return schedule


# -----------------------------------------
# BULK CREATE SCHEDULES (ATOMIC TRANSACTION)
# -----------------------------------------

@router.post("/bulk", dependencies=[Depends(require_admin)])
def bulk_create_schedules(
    payload: ScheduleBulkCreate,
    db: Session = Depends(get_db),
):
    """
    Save all schedule items in one atomic transaction (all or none).
    Rechecks teaching room, capacity, valid time range, DB conflicts,
    and internal overlaps under the shared advisory lock.
    """
    acquire_schedule_lock(db)
    created: list[Schedule] = []
    seen_intervals: list[tuple] = []

    try:
        for idx, item in enumerate(payload.items, start=1):
            room = db.query(Room).filter(Room.id == item.room_id).first()
            if not room:
                raise HTTPException(status_code=404, detail=f"Row {idx}: Room {item.room_id} not found.")
            if not is_teaching_room(room.room_type):
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Row {idx}: Cannot schedule a class in '{room.room_name or room.room_number}' "
                        f"(type: {room.room_type}). Non-teaching rooms are excluded."
                    ),
                )

            batch = db.query(Batch).filter(Batch.id == item.batch_id).first()
            if not batch:
                raise HTTPException(status_code=404, detail=f"Row {idx}: Batch {item.batch_id} not found.")

            faculty = db.query(Faculty).filter(Faculty.id == item.faculty_id).first()
            if not faculty:
                raise HTTPException(status_code=404, detail=f"Row {idx}: Faculty {item.faculty_id} not found.")

            if batch.student_count > room.capacity:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Row {idx}: Room capacity conflict for {room.room_number}: "
                        f"batch has {batch.student_count} students, room capacity is {room.capacity}."
                    ),
                )

            if item.end_time <= item.start_time:
                raise HTTPException(
                    status_code=400,
                    detail=f"Row {idx}: End time must be greater than start time.",
                )

            is_cancelled = (item.status or "Scheduled").strip().lower() in {"cancelled", "canceled"}
            if not is_cancelled:
                # Check overlap against earlier rows in this bulk payload
                for p_date, p_start, p_end, p_room, p_fac, p_batch in seen_intervals:
                    if p_date == item.schedule_date and p_start < item.end_time and p_end > item.start_time:
                        if p_room == item.room_id:
                            raise HTTPException(
                                status_code=409,
                                detail=f"Row {idx}: Room {room.room_number} overlaps another row in this plan on {item.schedule_date}.",
                            )
                        if p_fac == item.faculty_id:
                            raise HTTPException(
                                status_code=409,
                                detail=f"Row {idx}: Faculty {faculty.full_name} overlaps another row in this plan on {item.schedule_date}.",
                            )
                        if p_batch == item.batch_id:
                            raise HTTPException(
                                status_code=409,
                                detail=f"Row {idx}: Batch {batch.batch_code} overlaps another row in this plan on {item.schedule_date}.",
                            )

                # Check conflict against existing DB schedules
                try:
                    _check_schedule_conflicts(
                        db,
                        schedule_date=item.schedule_date,
                        start_time=item.start_time,
                        end_time=item.end_time,
                        room_id=item.room_id,
                        faculty_id=item.faculty_id,
                        batch_id=item.batch_id,
                        status=item.status,
                    )
                except HTTPException as exc:
                    raise HTTPException(status_code=409, detail=f"Row {idx}: {exc.detail}")

                seen_intervals.append(
                    (item.schedule_date, item.start_time, item.end_time, item.room_id, item.faculty_id, item.batch_id)
                )

            sched = Schedule(
                batch_id=item.batch_id,
                room_id=item.room_id,
                faculty_id=item.faculty_id,
                schedule_date=item.schedule_date,
                start_time=item.start_time,
                end_time=item.end_time,
                training_hours=item.training_hours,
                status=item.status,
            )
            db.add(sched)
            created.append(sched)

        db.commit()
        for sched in created:
            db.refresh(sched)
        return {
            "message": f"Saved {len(created)} schedule(s) in one transaction.",
            "created_count": len(created),
            "schedules": created,
        }
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


# -----------------------------------------
# CREATE SCHEDULE
# -----------------------------------------

@router.post("/", dependencies=[Depends(require_admin)])
def create_schedule(
    schedule_data: ScheduleCreate,
    db: Session = Depends(get_db)
):

    # Check room
    room = db.query(Room).filter(
        Room.id == schedule_data.room_id
    ).first()

    if not room:
        raise HTTPException(
            status_code=404,
            detail="Room not found"
        )
    if not is_teaching_room(room.room_type):
        raise HTTPException(
            status_code=400,
            detail=(
                f"Cannot schedule a class in '{room.room_name or room.room_number}' "
                f"(type: {room.room_type}). Non-teaching rooms are excluded from class schedules."
            ),
        )

    # Check batch
    batch = db.query(Batch).filter(
        Batch.id == schedule_data.batch_id
    ).first()

    if not batch:
        raise HTTPException(
            status_code=404,
            detail="Batch not found"
        )

    # Check faculty
    faculty = db.query(Faculty).filter(
        Faculty.id == schedule_data.faculty_id
    ).first()

    if not faculty:
        raise HTTPException(
            status_code=404,
            detail="Faculty member not found"
        )

    # Check room capacity
    if batch.student_count > room.capacity:

        raise HTTPException(
            status_code=400,
            detail=(
                f"Room capacity conflict: batch has "
                f"{batch.student_count} students but room "
                f"capacity is {room.capacity}."
            )
        )

    # Check time validity
    if schedule_data.end_time <= schedule_data.start_time:

        raise HTTPException(
            status_code=400,
            detail="End time must be greater than start time."
        )

    # Serialize concurrent schedule writes (shared with Batch Expansion Apply).
    acquire_schedule_lock(db)

    # Check room, faculty, and batch conflicts (ignoring cancelled sessions)
    _check_schedule_conflicts(
        db,
        schedule_date=schedule_data.schedule_date,
        start_time=schedule_data.start_time,
        end_time=schedule_data.end_time,
        room_id=schedule_data.room_id,
        faculty_id=schedule_data.faculty_id,
        batch_id=schedule_data.batch_id,
        status=schedule_data.status,
    )

    # Create schedule
    schedule = Schedule(
        batch_id=schedule_data.batch_id,
        room_id=schedule_data.room_id,
        faculty_id=schedule_data.faculty_id,
        schedule_date=schedule_data.schedule_date,
        start_time=schedule_data.start_time,
        end_time=schedule_data.end_time,
        training_hours=schedule_data.training_hours,
        status=schedule_data.status
    )

    db.add(schedule)
    db.commit()
    db.refresh(schedule)

    return {
        "message": "Schedule created successfully",
        "schedule": schedule
    }


# -----------------------------------------
# UPDATE SCHEDULE
# -----------------------------------------

@router.put("/{schedule_id}", dependencies=[Depends(require_admin)])
def update_schedule(
    schedule_id: int,
    schedule_data: ScheduleUpdate,
    db: Session = Depends(get_db)
):

    schedule = db.query(Schedule).filter(
        Schedule.id == schedule_id
    ).first()

    if not schedule:
        raise HTTPException(
            status_code=404,
            detail="Schedule not found"
        )

    update_data = schedule_data.model_dump(
        exclude_unset=True
    )

    for field, value in update_data.items():
        setattr(schedule, field, value)

    # Validate time after update
    if schedule.end_time <= schedule.start_time:

        raise HTTPException(
            status_code=400,
            detail="End time must be greater than start time."
        )

    # Validate room
    room = db.query(Room).filter(
        Room.id == schedule.room_id
    ).first()

    if not room:
        raise HTTPException(
            status_code=404,
            detail="Room not found"
        )
    if not is_teaching_room(room.room_type):
        raise HTTPException(
            status_code=400,
            detail=(
                f"Cannot schedule a class in '{room.room_name or room.room_number}' "
                f"(type: {room.room_type}). Non-teaching rooms are excluded from class schedules."
            ),
        )

    # Validate batch
    batch = db.query(Batch).filter(
        Batch.id == schedule.batch_id
    ).first()

    if not batch:
        raise HTTPException(
            status_code=404,
            detail="Batch not found"
        )

    # Capacity check
    if batch.student_count > room.capacity:

        raise HTTPException(
            status_code=400,
            detail=(
                f"Room capacity conflict: batch has "
                f"{batch.student_count} students but room "
                f"capacity is {room.capacity}."
            )
        )

    # Serialize concurrent schedule writes (shared with Batch Expansion Apply).
    acquire_schedule_lock(db)

    # Single consolidated conflict check (room, faculty, and batch)
    _check_schedule_conflicts(
        db,
        schedule_date=schedule.schedule_date,
        start_time=schedule.start_time,
        end_time=schedule.end_time,
        room_id=schedule.room_id,
        faculty_id=schedule.faculty_id,
        batch_id=schedule.batch_id,
        status=schedule.status,
        exclude_id=schedule.id,
    )

    db.commit()
    db.refresh(schedule)

    return {
        "message": "Schedule updated successfully",
        "schedule": schedule
    }


# -----------------------------------------
# DELETE SCHEDULE
# -----------------------------------------

@router.delete("/{schedule_id}", dependencies=[Depends(require_admin)])
def delete_schedule(
    schedule_id: int,
    db: Session = Depends(get_db)
):

    schedule = db.query(Schedule).filter(
        Schedule.id == schedule_id
    ).first()

    if not schedule:
        raise HTTPException(
            status_code=404,
            detail="Schedule not found"
        )

    db.delete(schedule)
    db.commit()

    return {
        "message": "Schedule deleted successfully",
        "schedule_id": schedule_id
    }