"""
Idempotent PostgreSQL migration for user registration, approval status,
profile attributes, and administrative audit logging.
"""

import sys
from pathlib import Path
from sqlalchemy import text

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from app.database import Base, SessionLocal, engine
from app.models.database_models import AdminAuditLog, Faculty, User


USER_COLUMN_MIGRATIONS = [
    ("mobile_number", "VARCHAR(20)"),
    ("gender", "VARCHAR(20)"),
    ("date_of_birth", "DATE"),
    ("requested_role", "VARCHAR(30)"),
    ("department", "VARCHAR(100)"),
    ("designation_or_course", "VARCHAR(150)"),
    ("address", "TEXT"),
    ("employee_or_student_id", "VARCHAR(80)"),
    ("account_status", "VARCHAR(20) NOT NULL DEFAULT 'Approved'"),
    ("status_reason", "TEXT"),
    ("reviewed_by", "INTEGER REFERENCES users(id) ON DELETE SET NULL"),
    ("reviewed_at", "TIMESTAMP"),
]


def run_migration():
    # Ensure base tables (including new admin_audit_logs) exist
    Base.metadata.create_all(bind=engine)

    with engine.begin() as conn:
        for col_name, col_def in USER_COLUMN_MIGRATIONS:
            conn.execute(
                text(f"ALTER TABLE users ADD COLUMN IF NOT EXISTS {col_name} {col_def};")
            )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_users_account_status ON users (account_status);"
            )
        )
        # Ensure previously seeded active accounts remain Approved
        conn.execute(
            text(
                "UPDATE users SET account_status = 'Approved' "
                "WHERE is_active = TRUE AND (account_status IS NULL OR account_status = '');"
            )
        )

    # Backfill department/designation/employee_id/requested_role for seeded faculty/admin users
    db = SessionLocal()
    try:
        for u in db.query(User).all():
            if not u.requested_role:
                u.requested_role = u.role
            if u.faculty_id:
                fac = db.query(Faculty).filter(Faculty.id == u.faculty_id).first()
                if fac:
                    if not u.employee_or_student_id:
                        u.employee_or_student_id = fac.employee_code
                    if not u.department:
                        u.department = fac.specialization or "Academic & Training"
                    if not u.designation_or_course:
                        u.designation_or_course = fac.designation
                    if not u.mobile_number and fac.phone:
                        u.mobile_number = fac.phone
            elif u.role == "Administrator":
                if not u.department:
                    u.department = "Centre Administration"
                if not u.designation_or_course:
                    u.designation_or_course = "System Administrator"
        db.commit()
    finally:
        db.close()

    print("PostgreSQL user registration & audit migration applied successfully.")


if __name__ == "__main__":
    run_migration()
