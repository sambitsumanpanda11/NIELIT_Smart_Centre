"""
Live utilisation anomaly detection service.

Rules:
- Evaluates the LAST 7 COMPLETED DAYS in India time (Asia/Kolkata):
  [today_ist - 7 days, today_ist - 1 day].
- Never includes future or planned classes.
- Never reads stale resource_utilisation seed rows.
- If there is no timetable in that 7-day window, returns ZERO alerts and status="Not enough data".
- Includes the evaluated window in every alert message.
"""

from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

try:
    from zoneinfo import ZoneInfo
    IST_TZ = ZoneInfo("Asia/Kolkata")
except Exception:
    IST_TZ = timezone(timedelta(hours=5, minutes=30))

UNDERUTILISATION_THRESHOLD = 20.0
OVERUTILISATION_THRESHOLD = 80.0


def detect_room_anomalies(db: Session):
    from app.routers.analytics import live_room_utilisation

    today_ist = datetime.now(IST_TZ).date()
    window_end = today_ist - timedelta(days=1)
    window_start = today_ist - timedelta(days=7)
    window_label = f"{window_start.isoformat()} to {window_end.isoformat()} (IST)"

    live = live_room_utilisation(
        start_date=window_start.isoformat(),
        end_date=window_end.isoformat(),
        hours_per_day=8.0,
        working_days="0,1,2,3,4",
        holidays="",
        db=db,
    )

    if not live.get("has_data"):
        return {
            "status": "Not enough data",
            "window_start": window_start.isoformat(),
            "window_end": window_end.isoformat(),
            "window": window_label,
            "total_anomalies": 0,
            "anomalies": [],
            "message": f"Not enough data — no timetable scheduled in {window_label}.",
        }

    anomalies = []
    for room in live.get("rooms", []):
        pct = room.get("utilisation_percentage")
        if pct is None:
            continue
        if pct < UNDERUTILISATION_THRESHOLD:
            anomaly_type = "Underutilisation"
            severity = "Medium" if pct == 0 else "Low"
            message = (
                f"{room['room_name']} ({room['room_number']}) scheduled at {pct}% "
                f"({room['scheduled_hours']}/{room['available_hours']} hrs) during {window_label}."
            )
        elif pct > OVERUTILISATION_THRESHOLD:
            anomaly_type = "Overutilisation"
            severity = "High" if pct >= 95 else "Medium"
            message = (
                f"{room['room_name']} ({room['room_number']}) heavily scheduled at {pct}% "
                f"({room['scheduled_hours']}/{room['available_hours']} hrs) during {window_label}."
            )
        else:
            continue

        anomalies.append({
            "room_id": room["room_id"],
            "room_name": room["room_name"],
            "anomaly_type": anomaly_type,
            "severity": severity,
            "average_utilisation": pct,
            "scheduled_hours": room["scheduled_hours"],
            "available_hours": room["available_hours"],
            "window_start": window_start.isoformat(),
            "window_end": window_end.isoformat(),
            "window": window_label,
            "message": message,
        })

    return {
        "status": "OK",
        "window_start": window_start.isoformat(),
        "window_end": window_end.isoformat(),
        "window": window_label,
        "total_anomalies": len(anomalies),
        "anomalies": anomalies,
    }
