"""
Idempotent migration and initial seed script for Facility #3:
Creates `students`, `attendance_logs`, and `free_slot_bookings` tables
and seeds the canonical NIELIT student roster into `students`.
"""

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.database import Base, SessionLocal, engine
from app.models.database_models import AttendanceLog, Batch, FreeSlotBooking, Student
from app.services.attendance_report_service import SAMPLE_STUDENT_CATALOG


def run_migration():
    print("Creating tables if not present (students, attendance_logs, free_slot_bookings)...")
    Base.metadata.create_all(
        bind=engine,
        tables=[
            Student.__table__,
            AttendanceLog.__table__,
            FreeSlotBooking.__table__,
        ],
    )

    db = SessionLocal()
    try:
        batch_map = {
            (b.batch_code or "").strip().upper(): b.id
            for b in db.query(Batch).all()
            if b.batch_code
        }
        existing_ids = {s[0] for s in db.query(Student.student_id).all()}

        inserted = 0
        for batch_code, roster in SAMPLE_STUDENT_CATALOG.items():
            matched_batch_id = batch_map.get(batch_code.upper())
            for stu_id, stu_name in roster:
                if stu_id not in existing_ids:
                    db.add(
                        Student(
                            student_id=stu_id,
                            student_name=stu_name,
                            batch_code=batch_code,
                            batch_id=matched_batch_id,
                            biometric_card_uid=f"RFID-{stu_id}",
                            status="Active",
                        )
                    )
                    existing_ids.add(stu_id)
                    inserted += 1

        db.commit()
        total_students = db.query(Student).count()
        print(f"Migration complete. Inserted {inserted} new students (total registered: {total_students}).")
    finally:
        db.close()


if __name__ == "__main__":
    run_migration()
