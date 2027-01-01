from datetime import datetime, timedelta, timezone
from typing import Optional
import hashlib
import json

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, require_admin
from app.database import get_db
from app.models.database_models import (
    AlertDismissal,
    NotificationDispatchLog,
    NotificationPreference,
    User,
)
from app.services.alert_service import generate_smart_alerts
from app.services.email_service import send_transactional_email
from app.services.notification_config import get_email_configuration_status

router = APIRouter(
    prefix="/alerts",
    tags=["Smart Alerts"],
)

SEVERITY_RANK = {"Low": 1, "Medium": 2, "High": 3}
IST_TZ = timezone(timedelta(hours=5, minutes=30))


def _to_utc_iso(dt: Optional[datetime]) -> Optional[str]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc).isoformat()
    return dt.astimezone(timezone.utc).isoformat()


class NotificationSettingsUpdate(BaseModel):
    recipient_email: Optional[str] = Field(default=None, max_length=150)
    email_alerts_enabled: Optional[bool] = None
    min_severity: Optional[str] = Field(default=None, pattern="^(Low|Medium|High)$")
    notify_equipment_maintenance: Optional[bool] = None
    notify_pending_users: Optional[bool] = None
    notify_schedule_conflicts: Optional[bool] = None


class AlertDispatchRequest(BaseModel):
    alert_id: Optional[str] = None
    recipient_email: Optional[str] = Field(default=None, max_length=150)
    dry_run: bool = False


def _get_or_create_preferences(db: Session) -> NotificationPreference:
    pref = db.query(NotificationPreference).order_by(NotificationPreference.id.asc()).first()
    if pref is None:
        pref = NotificationPreference(
            recipient_email="pandasambitsuman@gmail.com",
            email_alerts_enabled=True,
            min_severity="Medium",
            notify_equipment_maintenance=True,
            notify_pending_users=True,
            notify_schedule_conflicts=True,
        )
        db.add(pref)
        db.commit()
        db.refresh(pref)
    return pref


def _serialize_pref(pref: NotificationPreference) -> dict:
    return {
        "id": pref.id,
        "recipient_email": pref.recipient_email,
        "email_alerts_enabled": pref.email_alerts_enabled,
        "min_severity": pref.min_severity,
        "notify_equipment_maintenance": pref.notify_equipment_maintenance,
        "notify_pending_users": pref.notify_pending_users,
        "notify_schedule_conflicts": pref.notify_schedule_conflicts,
        "updated_at": _to_utc_iso(pref.updated_at),
    }


def _upsert_alert_state(db: Session, user_id: int, alert_id: str, new_status: str) -> AlertDismissal:
    row = (
        db.query(AlertDismissal)
        .filter(
            AlertDismissal.user_id == user_id,
            AlertDismissal.alert_id == alert_id,
        )
        .first()
    )
    now = datetime.utcnow()
    if row is None:
        row = AlertDismissal(
            user_id=user_id,
            alert_id=alert_id,
            status=new_status,
            updated_at=now,
        )
        db.add(row)
    else:
        # 'dismissed' supersedes 'read' unless explicitly reverted; read sets at least read
        if new_status == "dismissed" or row.status != "dismissed":
            row.status = new_status
        row.updated_at = now
    db.commit()
    db.refresh(row)
    return row


@router.get("/")
def get_smart_alerts(
    include_dismissed: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    is_admin = (current_user.role or "").strip().lower() == "administrator"
    raw = generate_smart_alerts(db, include_registration_alerts=is_admin)
    active_ids = {item["alert_id"] for item in raw.get("alerts", [])}

    # Clear dismissal state for alerts that have resolved so that if the issue
    # recurs later it will reappear cleanly for this user.
    user_rows = (
        db.query(AlertDismissal)
        .filter(AlertDismissal.user_id == current_user.id)
        .all()
    )
    stale_rows = [row for row in user_rows if row.alert_id not in active_ids]
    if stale_rows:
        for row in stale_rows:
            db.delete(row)
        db.commit()

    states = {
        row.alert_id: row.status
        for row in user_rows
        if row.alert_id in active_ids
    }

    enriched = []
    unread_count = 0
    dismissed_count = 0

    for item in raw.get("alerts", []):
        st = states.get(item["alert_id"])
        is_dismissed = st == "dismissed"
        is_read = st in ("read", "dismissed")
        if is_dismissed:
            dismissed_count += 1
            if not include_dismissed:
                continue
        elif not is_read:
            unread_count += 1

        enriched.append({
            **item,
            "is_read": is_read,
            "is_dismissed": is_dismissed,
        })

    high_count = sum(
        1 for item in enriched
        if (item.get("severity") or "").strip().lower() == "high"
    )
    medium_count = sum(
        1 for item in enriched
        if (item.get("severity") or "").strip().lower() == "medium"
    )
    low_count = sum(
        1 for item in enriched
        if (item.get("severity") or "").strip().lower() == "low"
    )

    return {
        "total_alerts": len(enriched),
        "high_alerts": high_count,
        "medium_alerts": medium_count,
        "low_alerts": low_count,
        "unread_count": unread_count,
        "dismissed_count": dismissed_count,
        "smtp_configured": get_email_configuration_status()["configured"],
        "load_alerts_status": raw.get("load_alerts_status", "OK"),
        "load_alerts_window": raw.get("load_alerts_window"),
        "load_alerts_message": raw.get("load_alerts_message"),
        "last_updated": raw.get("last_updated"),
        "alerts": enriched,
    }

@router.post("/{alert_id}/read")
def mark_alert_read(
    alert_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    row = _upsert_alert_state(db, current_user.id, alert_id.strip(), "read")
    return {"status": "success", "alert_id": row.alert_id, "state": row.status}


@router.post("/{alert_id}/dismiss")
def dismiss_alert(
    alert_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    row = _upsert_alert_state(db, current_user.id, alert_id.strip(), "dismissed")
    return {"status": "success", "alert_id": row.alert_id, "state": row.status}


@router.post("/read-all")
def mark_all_alerts_read(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    is_admin = (current_user.role or "").strip().lower() == "administrator"
    raw = generate_smart_alerts(db, include_registration_alerts=is_admin)
    existing = {
        row.alert_id: row
        for row in db.query(AlertDismissal)
        .filter(AlertDismissal.user_id == current_user.id)
        .all()
    }
    now = datetime.utcnow()
    updated = 0
    for item in raw.get("alerts", []):
        aid = item["alert_id"]
        row = existing.get(aid)
        if row is None:
            db.add(AlertDismissal(user_id=current_user.id, alert_id=aid, status="read", updated_at=now))
            updated += 1
        elif row.status != "dismissed" and row.status != "read":
            row.status = "read"
            row.updated_at = now
            updated += 1
    db.commit()
    return {"status": "success", "marked_read": updated}


@router.get("/settings")
def get_notification_settings(
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    pref = _get_or_create_preferences(db)
    smtp_status = get_email_configuration_status()
    dispatches = (
        db.query(NotificationDispatchLog)
        .order_by(NotificationDispatchLog.created_at.desc(), NotificationDispatchLog.id.desc())
        .limit(20)
        .all()
    )
    return {
        "status": "success",
        "preferences": _serialize_pref(pref),
        "smtp_status": smtp_status,
        "recent_dispatches": [
            {
                "id": d.id,
                "alert_id": d.alert_id,
                "recipient_email": d.recipient_email,
                "subject": d.subject,
                "channel": d.channel,
                "status": d.status,
                "detail": d.detail,
                "created_at": _to_utc_iso(d.created_at),
            }
            for d in dispatches
        ],
    }


@router.put("/settings")
def update_notification_settings(
    payload: NotificationSettingsUpdate,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin),
):
    pref = _get_or_create_preferences(db)
    if payload.recipient_email is not None:
        cleaned = payload.recipient_email.strip()
        if "@" not in cleaned:
            raise HTTPException(status_code=400, detail="Valid recipient_email is required.")
        pref.recipient_email = cleaned
    if payload.email_alerts_enabled is not None:
        pref.email_alerts_enabled = payload.email_alerts_enabled
    if payload.min_severity is not None:
        pref.min_severity = payload.min_severity
    if payload.notify_equipment_maintenance is not None:
        pref.notify_equipment_maintenance = payload.notify_equipment_maintenance
    if payload.notify_pending_users is not None:
        pref.notify_pending_users = payload.notify_pending_users
    if payload.notify_schedule_conflicts is not None:
        pref.notify_schedule_conflicts = payload.notify_schedule_conflicts

    pref.updated_by_user_id = admin_user.id
    pref.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(pref)
    return {"status": "success", "preferences": _serialize_pref(pref)}


def _build_dispatch_fingerprint(
    recipient: str,
    selected: list,
    alert_id: Optional[str] = None,
) -> str:
    """
    Build a deterministic fingerprint for an alert email.

    Generated timestamps and list ordering are deliberately excluded.
    """
    stable_fields = (
        "alert_id",
        "room_id",
        "room_name",
        "alert_type",
        "severity",
        "priority",
        "average_utilisation",
        "anomaly_days",
        "longest_consecutive_days",
        "message",
        "recommendation",
        "suggested_action",
        "route_target",
    )

    stable_alerts = []

    for alert in selected:
        stable_alerts.append({
            field: alert.get(field)
            for field in stable_fields
        })

    stable_alerts.sort(
        key=lambda item: (
            str(item.get("alert_id") or ""),
            str(item.get("room_id") or ""),
        )
    )

    fingerprint_data = {
        "recipient": recipient.strip().casefold(),
        "dispatch_type": "single" if alert_id else "digest",
        "requested_alert_id": alert_id,
        "alerts": stable_alerts,
    }

    canonical_data = json.dumps(
        fingerprint_data,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        default=str,
    )

    return hashlib.sha256(
        canonical_data.encode("utf-8")
    ).hexdigest()


def _filter_alerts_by_preferences(alerts: list, pref: NotificationPreference) -> list:
    """Apply severity and category preferences to individual alerts and digests."""
    min_rank = SEVERITY_RANK.get(pref.min_severity, 2)

    selected = [
        alert
        for alert in alerts
        if SEVERITY_RANK.get(alert.get("severity"), 1) >= min_rank
    ]

    if not pref.notify_equipment_maintenance:
        selected = [
            alert for alert in selected
            if alert.get("alert_id") != "EQUIPMENT-MAINTENANCE-REQUIRED"
        ]

    if not pref.notify_pending_users:
        selected = [
            alert for alert in selected
            if alert.get("alert_id") != "AUTH-PENDING-REGISTRATIONS"
        ]

    if not pref.notify_schedule_conflicts:
        selected = [
            alert for alert in selected
            if alert.get("alert_id") != "SCHEDULE-CONFLICTS-DETECTED"
        ]

    return selected


@router.post("/dispatch")
def dispatch_alert_email(
    payload: AlertDispatchRequest,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin),
):
    pref = _get_or_create_preferences(db)
    recipient = (payload.recipient_email or pref.recipient_email or "").strip()
    if "@" not in recipient:
        raise HTTPException(status_code=400, detail="Valid recipient email address is required.")

    raw = generate_smart_alerts(db, include_registration_alerts=True)
    all_alerts = raw.get("alerts", [])

    if payload.alert_id:
        matching_alerts = [
            alert for alert in all_alerts
            if alert["alert_id"] == payload.alert_id
        ]

        if not matching_alerts:
            raise HTTPException(
                status_code=404,
                detail=f"Alert '{payload.alert_id}' is not currently active.",
            )

        selected = _filter_alerts_by_preferences(matching_alerts, pref)

        if not selected:
            raise HTTPException(
                status_code=404,
                detail=(
                    f"Alert '{payload.alert_id}' is excluded by the "
                    "current notification preferences."
                ),
            )
    else:
        selected = _filter_alerts_by_preferences(all_alerts, pref)

    if selected:
        subject = (
            f"[NIELIT Smart Centre] {selected[0]['severity']} Alert: {selected[0]['alert_type']}"
            if len(selected) == 1
            else f"[NIELIT Smart Centre] Operational Alert Digest ({len(selected)} Active Alerts)"
        )
        lines = [
            "NIELIT Bhubaneswar — Smart Centre Alert Digest",
            f"Generated At: {datetime.now(IST_TZ).strftime('%d-%b-%Y %I:%M %p IST')}",
            f"Active Alerts Matching Criteria ({len(selected)}):",
            "-" * 60,
        ]
        for idx, item in enumerate(selected, start=1):
            lines.append(
                f"{idx}. [{item['severity'].upper()}] {item['alert_type']} — {item.get('room_name', 'Campus')}\n"
                f"   Detail: {item['message']}\n"
                f"   Action: {item.get('suggested_action', item.get('recommendation', ''))}"
            )
        body = "\n".join(lines)
    else:
        subject = "[NIELIT Smart Centre] System Health Check — All Clear"
        body = (
            "NIELIT Bhubaneswar — Smart Centre Alert Digest\n"
            f"Checked At: {datetime.now(IST_TZ).strftime('%d-%b-%Y %I:%M %p IST')}\n"
            "No alerts currently exceed your configured severity threshold."
        )

    fingerprint = _build_dispatch_fingerprint(
        recipient=recipient,
        selected=selected,
        alert_id=payload.alert_id,
    )

    smtp_status = get_email_configuration_status()
    should_send = (
        not payload.dry_run
        and smtp_status["configured"]
        and pref.email_alerts_enabled
    )

    if should_send:
        # Serialize identical dispatches until this transaction commits.
        db.execute(
            text(
                "SELECT pg_advisory_xact_lock("
                "hashtextextended(:fingerprint, 0))"
            ),
            {"fingerprint": fingerprint},
        )

        previous_dispatch = (
            db.query(NotificationDispatchLog)
            .filter(
                NotificationDispatchLog.fingerprint == fingerprint,
                NotificationDispatchLog.status == "Sent",
            )
            .order_by(NotificationDispatchLog.created_at.desc())
            .first()
        )

        if previous_dispatch is not None:
            duplicate_response = {
                "status": "duplicate_skipped",
                "message": (
                    "An identical alert email was already sent. "
                    "No additional email was sent."
                ),
                "dispatch": {
                    "id": previous_dispatch.id,
                    "alert_id": previous_dispatch.alert_id,
                    "recipient_email": previous_dispatch.recipient_email,
                    "subject": previous_dispatch.subject,
                    "status": previous_dispatch.status,
                    "detail": previous_dispatch.detail,
                    "preview_body": body,
                    "created_at": _to_utc_iso(previous_dispatch.created_at),
                },
                "smtp_configured": smtp_status["configured"],
            }
            db.rollback()
            return duplicate_response

        ok, msg = send_transactional_email(recipient, subject, body)
        dispatch_status = "Sent" if ok else "Failed"
        detail_msg = msg

    else:
        dispatch_status = "Simulated"
        detail_msg = (
            "Email alert preview logged (dry-run mode)"
            if payload.dry_run
            else (
                "Email notifications paused in preferences; audit log recorded"
                if not pref.email_alerts_enabled
                else (
                    f"SMTP credentials not configured "
                    f"({', '.join(smtp_status['missing'])}); audit preview saved"
                )
            )
        )

    log_entry = NotificationDispatchLog(
        alert_id=payload.alert_id or "DIGEST",
        fingerprint=fingerprint,
        recipient_email=recipient,
        subject=subject,
        channel="SMTP",
        status=dispatch_status,
        detail=detail_msg,
        triggered_by_user_id=admin_user.id,
    )
    db.add(log_entry)
    db.commit()
    db.refresh(log_entry)
    return {
        "status": "success",
        "dispatch": {
            "id": log_entry.id,
            "alert_id": log_entry.alert_id,
            "recipient_email": log_entry.recipient_email,
            "subject": log_entry.subject,
            "status": log_entry.status,
            "detail": log_entry.detail,
            "preview_body": body,
            "created_at": _to_utc_iso(log_entry.created_at),
        },
        "smtp_configured": smtp_status["configured"],
    }
