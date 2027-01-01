"""
Idempotent migration and initial configuration seed script for Facility #4:
Creates `alert_dismissals`, `notification_preferences`, and `notification_dispatch_logs` tables
and seeds a default NotificationPreference row if none exists.
"""

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.database import Base, SessionLocal, engine
from app.models.database_models import AlertDismissal, NotificationDispatchLog, NotificationPreference


def run_migration():
    print("Creating Facility #4 tables if not present (alert_dismissals, notification_preferences, notification_dispatch_logs)...")
    Base.metadata.create_all(
        bind=engine,
        tables=[
            AlertDismissal.__table__,
            NotificationPreference.__table__,
            NotificationDispatchLog.__table__,
        ],
    )

    db = SessionLocal()
    try:
        existing_pref = db.query(NotificationPreference).first()
        if existing_pref is None:
            db.add(
                NotificationPreference(
                    recipient_email="pandasambitsuman@gmail.com",
                    email_alerts_enabled=True,
                    min_severity="Medium",
                    notify_equipment_maintenance=True,
                    notify_pending_users=True,
                    notify_schedule_conflicts=True,
                )
            )
            db.commit()
            print("Seeded default notification preferences row.")
        else:
            print("Notification preferences already present.")
    finally:
        db.close()


if __name__ == "__main__":
    run_migration()
