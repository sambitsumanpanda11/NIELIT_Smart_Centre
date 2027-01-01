
from datetime import date, time
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.deps import require_admin
from app.database import get_db
from app.services.optimization_service import (
    optimize_room_schedule,
)
from app.services.weekly_scheduler_service import (
    apply_weekly_sessions,
    generate_weekly_preview,
)


router = APIRouter(
    prefix="/optimization",
    tags=["Intelligent Resource Optimization"],
)


class OptimizationSession(BaseModel):
    session_name: Optional[str] = None
    batch_id: int = Field(gt=0)
    faculty_id: int = Field(gt=0)
    duration_hours: float = Field(gt=0, le=8)


class OptimizationRequest(BaseModel):
    schedule_date: date

    preferred_start: time = time(9, 0)
    preferred_end: time = time(17, 0)

    slot_minutes: int = Field(
        default=30,
        ge=5,
        le=120,
    )

    time_limit: float = Field(
        default=10,
        gt=0,
        le=60,
    )

    sessions: list[OptimizationSession] = Field(
        min_length=1,
        max_length=20,
    )


@router.post("/recommendations")
def generate_optimization_recommendations(
    request: OptimizationRequest,
    db: Session = Depends(get_db),
):
    try:

        result = optimize_room_schedule(
            db=db,
            schedule_date=request.schedule_date,
            requested_sessions=request.sessions,
            preferred_start=request.preferred_start,
            preferred_end=request.preferred_end,
            slot_minutes=request.slot_minutes,
            time_limit=request.time_limit,
        )

        return result

    except LookupError as error:

        raise HTTPException(
            status_code=404,
            detail=str(error),
        )

    except ValueError as error:

        raise HTTPException(
            status_code=400,
            detail=str(error),
        )

    except Exception as error:

        db.rollback()

        raise HTTPException(
            status_code=500,
            detail=f"Optimisation failed: {str(error)}",
        )


class WeeklyPreviewRequest(BaseModel):
    start_date: date
    end_date: date
    holidays: str = ""


class WeeklyApplyItem(BaseModel):
    schedule_date: date
    start_time: time
    end_time: time
    batch_id: int = Field(gt=0)
    faculty_id: int = Field(gt=0)
    room_id: int = Field(gt=0)


class WeeklyApplyRequest(BaseModel):
    holidays: str = ""
    items: list[WeeklyApplyItem] = Field(min_length=1, max_length=500)


@router.post("/weekly/preview", dependencies=[Depends(require_admin)])
def preview_weekly_timetable(
    request: WeeklyPreviewRequest,
    db: Session = Depends(get_db),
):
    return generate_weekly_preview(
        db=db,
        start_date=request.start_date,
        end_date=request.end_date,
        holidays_raw=request.holidays,
    )


@router.post("/weekly/apply", dependencies=[Depends(require_admin)])
def apply_weekly_timetable(
    request: WeeklyApplyRequest,
    db: Session = Depends(get_db),
):
    return apply_weekly_sessions(
        db=db,
        items=[item.model_dump() for item in request.items],
        holidays_raw=request.holidays,
    )
