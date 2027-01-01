from datetime import datetime, timezone

from app.core.scheduling_rules import is_faculty_available
from app.models.database_models import Equipment, Faculty, Room, User
from app.services.anomaly_detection_service import detect_room_anomalies


def generate_smart_alerts(db, include_registration_alerts: bool = False):
    result = detect_room_anomalies(db)

    alerts = []

    # 1. Room maintenance alerts (database rooms.status)
    maintenance_rooms = (
        db.query(Room)
        .filter(Room.status.ilike("maintenance"))
        .order_by(Room.id.asc())
        .all()
    )
    for rm in maintenance_rooms:
        alerts.append({
            "alert_id": f"ROOM-{rm.id}-MAINTENANCE",
            "room_id": rm.id,
            "room_name": rm.room_name or rm.room_number,
            "alert_type": "Room Maintenance",
            "severity": "Medium",
            "priority": 2,
            "average_utilisation": None,
            "anomaly_days": 1,
            "longest_consecutive_days": 1,
            "message": f"{rm.room_name or rm.room_number} ({rm.room_number}) is currently marked as Maintenance.",
            "recommendation": "Complete maintenance checks and update room status in Management Dashboard.",
            "suggested_action": "Open Management Dashboard -> Rooms",
            "route_target": "registry",
            "generated_at": datetime.now(timezone.utc).isoformat(),
        })

    # 2. Equipment maintenance / inactive / faulty alerts (database equipment.status)
    maintenance_equipment = (
        db.query(Equipment)
        .filter(Equipment.status.in_(["Under Maintenance", "Inactive", "Faulty"]))
        .order_by(Equipment.id.asc())
        .all()
    )
    if maintenance_equipment:
        codes = ", ".join(eq.asset_code for eq in maintenance_equipment[:3])
        extra = f" (+{len(maintenance_equipment) - 3} more)" if len(maintenance_equipment) > 3 else ""
        alerts.append({
            "alert_id": "EQUIPMENT-MAINTENANCE-REQUIRED",
            "room_id": maintenance_equipment[0].room_id,
            "room_name": "IT Asset & Equipment Inventory",
            "alert_type": "Equipment Maintenance",
            "severity": "Medium",
            "priority": 2,
            "average_utilisation": None,
            "anomaly_days": len(maintenance_equipment),
            "longest_consecutive_days": len(maintenance_equipment),
            "message": f"{len(maintenance_equipment)} equipment asset(s) flagged as Under Maintenance/Inactive/Faulty: {codes}{extra}.",
            "recommendation": "Inspect hardware status and update asset maintenance records in Management Dashboard.",
            "suggested_action": "Open Management Dashboard -> Equipment & Assets",
            "route_target": "registry",
            "generated_at": datetime.now(timezone.utc).isoformat(),
        })

    # 3. Faculty availability alerts (database faculty.availability_status)
    unavailable_faculty = [
        f for f in db.query(Faculty).order_by(Faculty.id.asc()).all()
        if not is_faculty_available(f)
    ]
    for fac in unavailable_faculty:
        alerts.append({
            "alert_id": f"FACULTY-UNAVAILABLE-{fac.id}",
            "room_id": None,
            "room_name": "Faculty",
            "alert_type": "Faculty Availability",
            "severity": "Low",
            "priority": 3,
            "average_utilisation": None,
            "anomaly_days": 1,
            "longest_consecutive_days": 1,
            "message": f"Faculty {fac.full_name} ({fac.employee_code}) status is '{fac.availability_status}'.",
            "recommendation": "Verify assigned sessions for this faculty member in the Timetable.",
            "suggested_action": "Open Timetable & Scheduler",
            "route_target": "timetable",
            "generated_at": datetime.now(timezone.utc).isoformat(),
        })

    # 4. Admin-only: Pending user approvals
    pending_users = (
        db.query(User)
        .filter(User.account_status == "Pending")
        .order_by(User.created_at.desc())
        .all()
        if include_registration_alerts
        else []
    )
    if pending_users:
        names = ", ".join(u.full_name for u in pending_users[:3])
        extra = f" (+{len(pending_users) - 3} more)" if len(pending_users) > 3 else ""
        alerts.append({
            "alert_id": "AUTH-PENDING-REGISTRATIONS",
            "room_id": None,
            "room_name": "User Management Portal",
            "alert_type": "Pending User Approvals",
            "severity": "Medium",
            "priority": 1,
            "average_utilisation": None,
            "anomaly_days": len(pending_users),
            "longest_consecutive_days": len(pending_users),
            "message": f"{len(pending_users)} new user registration(s) awaiting Administrator approval: {names}{extra}.",
            "recommendation": "Review applicant role, department, and credentials in User Management.",
            "suggested_action": "Open User Management (/admin/users) to approve or reject pending accounts",
            "route_target": "users",
            "generated_at": datetime.now(timezone.utc).isoformat(),
        })

    # 5. Real schedule / faculty / room / capacity conflict detection
    try:
        from app.routers.analytics import detect_schedule_conflicts
        conflict_data = detect_schedule_conflicts(db=db)
        total_conflicts = conflict_data.get("total_conflicts", 0)
        if total_conflicts > 0:
            first_c = conflict_data["conflicts"][0]
            alerts.append({
                "alert_id": "SCHEDULE-CONFLICTS-DETECTED",
                "room_id": first_c.get("room_id"),
                "room_name": "Timetable & Room Allocation",
                "alert_type": "Schedule Conflict",
                "severity": "High",
                "priority": 1,
                "average_utilisation": None,
                "anomaly_days": total_conflicts,
                "longest_consecutive_days": total_conflicts,
                "message": f"{total_conflicts} scheduling conflict(s) detected across room/faculty/capacity allocations (first: {first_c.get('message', 'Overlap')}).",
                "recommendation": "Resolve clashes using AI Conflict-Free Scheduler or edit overlapping timetable slots.",
                "suggested_action": "Open Timetable & Scheduler",
                "route_target": "timetable",
                "generated_at": datetime.now(timezone.utc).isoformat(),
            })
    except Exception:
        pass

    # 6. Live room load anomalies (last 7 completed days IST, teaching rooms only)
    for anomaly in result.get("anomalies", []):
        severity = anomaly["severity"]
        if severity == "High":
            priority = 1
            action = "Immediate attention required"
        elif severity == "Medium":
            priority = 2
            action = "Review and take corrective action"
        else:
            priority = 3
            action = "Monitor the room utilisation"

        alerts.append({
            "alert_id": f"ROOM-{anomaly['room_id']}-{anomaly['anomaly_type'].upper()}",
            "room_id": anomaly["room_id"],
            "room_name": anomaly["room_name"],
            "alert_type": anomaly["anomaly_type"],
            "severity": severity,
            "priority": priority,
            "average_utilisation": anomaly["average_utilisation"],
            "anomaly_days": anomaly.get("anomaly_days"),
            "longest_consecutive_days": anomaly.get("longest_consecutive_days"),
            "message": anomaly["message"],
            "recommendation": anomaly.get("recommendation"),
            "suggested_action": action,
            "route_target": "analytics",
            "generated_at": datetime.now(timezone.utc).isoformat(),
        })

    # Deduplicate defensively by alert_id while preserving priority order
    alerts.sort(key=lambda item: item["priority"])
    seen_ids: set[str] = set()
    deduped = []
    for item in alerts:
        aid = item["alert_id"]
        if aid in seen_ids:
            continue
        seen_ids.add(aid)
        deduped.append(item)

    return {
        "total_alerts": len(deduped),
        "high_alerts": sum(1 for a in deduped if a["severity"] == "High"),
        "medium_alerts": sum(1 for a in deduped if a["severity"] == "Medium"),
        "low_alerts": sum(1 for a in deduped if a["severity"] == "Low"),
        "load_alerts_status": result.get("status", "OK"),
        "load_alerts_window": result.get("window"),
        "load_alerts_message": result.get("message") if result.get("status") == "Not enough data" else None,
        "last_updated": datetime.now(timezone.utc).isoformat(),
        "alerts": deduped,
    }
