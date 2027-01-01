"""
Idempotent database migration & user seeding script for NIELIT Smart Centre authentication.
Creates auth tables (`users`, `user_sessions`, `auth_tokens`) if missing and provisions
Administrator and Faculty accounts linked to existing Faculty records.
"""

import os
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from app.core.encryption import email_lookup_hash
from app.core.security import hash_password
from app.database import Base, SessionLocal, engine
from app.models.database_models import Faculty, User


def seed_auth_data():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()

    admin_password = os.getenv("SEED_ADMIN_PASSWORD", "NielitAdmin@2026")
    faculty_password = os.getenv("SEED_FACULTY_PASSWORD", "NielitFaculty@2026")

    try:
        # 1. Seed Primary Administrator Account
        admin_user = (
            db.query(User)
            .filter(
                (User.username == "admin")
                | (User.email_lookup_hash == email_lookup_hash("pandasambitsuman@gmail.com"))
            )
            .first()
        )
        if not admin_user:
            admin_user = User(
                username="admin",
                email="pandasambitsuman@gmail.com",
                full_name="System Administrator (NIELIT Bhubaneswar)",
                password_hash=hash_password(admin_password),
                role="Administrator",
                faculty_id=None,
                is_active=True,
                is_email_verified=True,
            )
            db.add(admin_user)
            print("Created Administrator account: pandasambitsuman@gmail.com (username: admin)")
        else:
            print("Administrator account already exists:", admin_user.email)

        # 2. Link Director Incharge (FAC-001) as Administrator if present and not yet linked
        director_faculty = db.query(Faculty).filter(Faculty.employee_code == "FAC-001").first()
        if director_faculty and director_faculty.email:
            dir_email = director_faculty.email.strip().lower()
            dir_user = db.query(User).filter(
                (User.email == dir_email) | (User.username == "fac-001")
            ).first()
            if not dir_user:
                dir_user = User(
                    username="fac-001",
                    email=dir_email,
                    full_name=director_faculty.full_name,
                    password_hash=hash_password(admin_password),
                    role="Administrator",
                    faculty_id=director_faculty.id,
                    is_active=True,
                    is_email_verified=True,
                )
                db.add(dir_user)
                print(f"Created Director Administrator account: {dir_email} (username: fac-001)")

        # 3. Provision Faculty Accounts from existing PostgreSQL `faculty` rows
        faculty_rows = db.query(Faculty).order_by(Faculty.id.asc()).all()
        for fac in faculty_rows:
            if not fac.email or fac.employee_code == "FAC-001":
                continue
            clean_email = fac.email.strip().lower()
            clean_username = fac.employee_code.strip().lower()
            existing = db.query(User).filter(
                (User.email == clean_email) | (User.username == clean_username)
            ).first()
            if not existing:
                user = User(
                    username=clean_username,
                    email=clean_email,
                    full_name=fac.full_name,
                    password_hash=hash_password(faculty_password),
                    role="Faculty",
                    faculty_id=fac.id,
                    is_active=True,
                    is_email_verified=True,
                )
                db.add(user)
                print(f"Created Faculty account: {clean_email} (username: {clean_username})")

        db.commit()
        total = db.query(User).count()
        print(f"Auth seeding complete. Total users in PostgreSQL: {total}")
    finally:
        db.close()


if __name__ == "__main__":
    seed_auth_data()
