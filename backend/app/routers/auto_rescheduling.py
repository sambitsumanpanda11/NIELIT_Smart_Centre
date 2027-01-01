import hmac
import json

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.deps import require_admin
from app.database import get_db
from app.models.database_models import (
    AdminAuditLog,
    Batch,
    Schedule,
    User,
)
from app.services.rescheduling_service import (
    build_rescheduling_preview,
)


router = APIRouter(
    prefix="/auto-rescheduling",
    tags=["Automatic Rescheduling"],
)


class ReschedulingApplyRequest(BaseModel):
    preview_fingerprint: str = Field(
        min_length=64,
        max_length=64,
    )


@router.post("/preview")
def preview_rescheduling(
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """
    Generate a read-only preview of overdue pending sessions.
    """
    return build_rescheduling_preview(db)


@router.post("/apply")
def apply_rescheduling(
    payload: ReschedulingApplyRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """
    Apply only a freshly validated Administrator-approved preview.
    """

    try:
        # Prevent concurrent schedule writes while validating and applying.
        db.execute(
            text(
                "LOCK TABLE schedules "
                "IN SHARE ROW EXCLUSIVE MODE"
            )
        )

        preview = build_rescheduling_preview(db)

        if not hmac.compare_digest(
            payload.preview_fingerprint,
            preview["preview_fingerprint"],
        ):
            raise HTTPException(
                status_code=409,
                detail=(
                    "The timetable or resource data has changed "
                    "since the preview. Generate a new preview."
                ),
            )

        if not preview["can_apply"]:
            raise HTTPException(
                status_code=409,
                detail=(
                    "The current preview contains blocked sessions "
                    "or no eligible pending sessions."
                ),
            )

        schedule_ids = [
            item["schedule_id"]
            for item in preview["sessions"]
        ]

        schedules = (
            db.query(Schedule)
            .filter(Schedule.id.in_(schedule_ids))
            .with_for_update()
            .all()
        )

        schedules_by_id = {
            schedule.id: schedule
            for schedule in schedules
        }

        if len(schedules_by_id) != len(schedule_ids):
            raise HTTPException(
                status_code=409,
                detail="One or more sessions no longer exist.",
            )

        changes = []

        for item in preview["sessions"]:
            schedule = schedules_by_id[item["schedule_id"]]

            if str(schedule.status or "").strip().lower() != "scheduled":
                raise HTTPException(
                    status_code=409,
                    detail=(
                        f"Schedule {schedule.id} is no longer "
                        "in Scheduled status."
                    ),
                )

            old_date = schedule.schedule_date.isoformat()
            new_date = item["new_date"]

            schedule.schedule_date = datetime.strptime(
                new_date,
                "%Y-%m-%d",
            ).date()

            changes.append({
                "schedule_id": schedule.id,
                "batch_code": item["batch_code"],
                "old_date": old_date,
                "new_date": new_date,
            })

        batch_changes = []

        for batch_id, item in preview["batch_end_dates"].items():
            if not item["will_extend"]:
                continue

            batch = (
                db.query(Batch)
                .filter(Batch.id == int(batch_id))
                .with_for_update()
                .first()
            )

            if not batch:
                raise HTTPException(
                    status_code=409,
                    detail=f"Batch {batch_id} no longer exists.",
                )

            batch_changes.append({
                "batch_id": batch.id,
                "batch_code": batch.batch_code,
                "old_end_date": (
                    batch.end_date.isoformat()
                    if batch.end_date else None
                ),
                "new_end_date": item["proposed_end_date"],
            })

            batch.end_date = datetime.strptime(
                item["proposed_end_date"],
                "%Y-%m-%d",
            ).date()

        client_ip = (
            request.client.host
            if request.client
            else "unknown"
        )

        audit_details = {
            "action": "Automatic timetable rescheduling",
            "system_date": preview["system_date"],
            "timezone": preview["timezone"],
            "moved_sessions": changes,
            "batch_end_date_changes": batch_changes,
            "preview_fingerprint": preview["preview_fingerprint"],
        }

        db.add(
            AdminAuditLog(
                admin_user_id=admin.id,
                target_user_id=None,
                action="AUTO_RESCHEDULE_APPLIED",
                details=json.dumps(
                    audit_details,
                    sort_keys=True,
                ),
                ip_address=client_ip[:64],
            )
        )

        db.commit()

        return {
            "success": True,
            "message": "Overdue timetable sessions rescheduled successfully.",
            "system_date": preview["system_date"],
            "moved_count": len(changes),
            "batch_extensions": len(batch_changes),
            "changes": changes,
            "batch_changes": batch_changes,
        }

    except HTTPException:
        db.rollback()
        raise

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail=(
                "Automatic rescheduling failed. "
                "All changes were rolled back."
            ),
        )

