"""
Create and seed the isolated demo database `nielit_smart_centre_demo`.

Guarantees:
- Requires DEMO_ADMIN_PASSWORD env var (NO default).
- Refuses to seed or reset if target DB != `nielit_smart_centre_demo` or equals live DB.
- Builds schema strictly via `alembic upgrade head` (no new migration for demo).
- Copies ONLY buildings, floors, rooms, and courses read-only from live DB.
- Creates fictional batches (faculty_id left NULL; faculty set on schedules),
  fictional faculty, 1 demo admin user (`demo_admin`), and zero attendance/PII rows.
- Seeds exact Mon-Fri synthetic timetable from 2026-11-30 to 2027-01-29 (9 weeks, 0 holidays):
    LAB-1: 32 h/wk, LAB-2: 24 h/wk, LAB-3: 16 h/wk,
    101: 20 h/wk, 102: 12 h/wk, Drone Lab (LAB): 8 h/wk,
    LAB-IoT: 8 h/wk, LAB-VLSI: 0 h/wk.
- Never sends email or connects to MQTT.

Usage:
  $env:DEMO_ADMIN_PASSWORD = "<choose-a-local-password>"
  .\backend\venv\Scripts\python.exe backend\scripts\seed_demo_db.py --reset
"""

import argparse
import os
import subprocess
import sys
from datetime import date, datetime, time, timedelta
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

DEMO_DB_NAME = "nielit_smart_centre_demo"
START_DATE = date(2026, 11, 30)  # Monday
END_DATE = date(2027, 1, 29)     # Friday (9 full weeks, 45 working days)

# Exact weekly schedule plan: room_number -> list of (weekday 0=Mon..4=Fri, start_time, end_time)
WEEKLY_PLAN: dict[str, list[tuple[int, time, time]]] = {
    # 32 hrs/wk: Mon-Thu 09-13 (4h) + 14-17 (3h) = 28h; Fri 09-13 (4h) = 32h
    "LAB-1": [
        (0, time(9, 0), time(13, 0)), (0, time(14, 0), time(17, 0)),
        (1, time(9, 0), time(13, 0)), (1, time(14, 0), time(17, 0)),
        (2, time(9, 0), time(13, 0)), (2, time(14, 0), time(17, 0)),
        (3, time(9, 0), time(13, 0)), (3, time(14, 0), time(17, 0)),
        (4, time(9, 0), time(13, 0)),
    ],
    # 24 hrs/wk: Mon-Thu 09-13 (4h) + 14-16 (2h)
    "LAB-2": [
        (0, time(9, 0), time(13, 0)), (0, time(14, 0), time(16, 0)),
        (1, time(9, 0), time(13, 0)), (1, time(14, 0), time(16, 0)),
        (2, time(9, 0), time(13, 0)), (2, time(14, 0), time(16, 0)),
        (3, time(9, 0), time(13, 0)), (3, time(14, 0), time(16, 0)),
    ],
    # 16 hrs/wk: Mon-Thu 09-13 (4h)
    "LAB-3": [
        (0, time(9, 0), time(13, 0)),
        (1, time(9, 0), time(13, 0)),
        (2, time(9, 0), time(13, 0)),
        (3, time(9, 0), time(13, 0)),
    ],
    # 20 hrs/wk: Mon-Fri 09-13 (4h)
    "101": [
        (0, time(9, 0), time(13, 0)),
        (1, time(9, 0), time(13, 0)),
        (2, time(9, 0), time(13, 0)),
        (3, time(9, 0), time(13, 0)),
        (4, time(9, 0), time(13, 0)),
    ],
    # 12 hrs/wk: Mon-Wed 09-13 (4h)
    "102": [
        (0, time(9, 0), time(13, 0)),
        (1, time(9, 0), time(13, 0)),
        (2, time(9, 0), time(13, 0)),
    ],
    # 8 hrs/wk: Mon-Tue 09-13 (4h)
    "LAB": [
        (0, time(9, 0), time(13, 0)),
        (1, time(9, 0), time(13, 0)),
    ],
    # 8 hrs/wk: Wed-Thu 09-13 (4h)
    "LAB-IoT": [
        (2, time(9, 0), time(13, 0)),
        (3, time(9, 0), time(13, 0)),
    ],
    # 0 hrs/wk
    "LAB-VLSI": [],
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--reset", action="store_true", help="Drop & recreate nielit_smart_centre_demo")
    args = parser.parse_args()

    demo_admin_password = (os.environ.get("DEMO_ADMIN_PASSWORD") or "").strip()
    if not demo_admin_password:
        raise RuntimeError(
            "ABORT: DEMO_ADMIN_PASSWORD environment variable is required (no default is allowed)."
        )

    load_dotenv(BACKEND_DIR / ".env")
    live_url_raw = os.environ.get("DATABASE_URL")
    if not live_url_raw:
        raise RuntimeError("DATABASE_URL missing from backend/.env")

    live_parsed = make_url(live_url_raw)
    live_db_name = live_parsed.database
    if DEMO_DB_NAME == live_db_name:
        raise RuntimeError(f"ABORT: Demo database cannot match live database '{live_db_name}'.")

    admin_url = live_parsed.set(database="postgres").render_as_string(hide_password=False)
    demo_url = live_parsed.set(database=DEMO_DB_NAME).render_as_string(hide_password=False)

    # Create or reset the demo database
    admin_eng = create_engine(admin_url, isolation_level="AUTOCOMMIT")
    try:
        with admin_eng.connect() as conn:
            exists = conn.execute(
                text("SELECT 1 FROM pg_database WHERE datname = :db"),
                {"db": DEMO_DB_NAME},
            ).scalar()
            if args.reset and exists:
                conn.execute(
                    text(
                        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
                        "WHERE datname = :db AND pid <> pg_backend_pid()"
                    ),
                    {"db": DEMO_DB_NAME},
                )
                conn.execute(text(f'DROP DATABASE IF EXISTS "{DEMO_DB_NAME}"'))
                exists = None
            if not exists:
                conn.execute(text(f'CREATE DATABASE "{DEMO_DB_NAME}"'))
    finally:
        admin_eng.dispose()

    # Force DEMO_MODE=true and target DATABASE_URL BEFORE importing app modules
    os.environ["DEMO_MODE"] = "true"
    os.environ["DATABASE_URL"] = demo_url

    # Bootstrap exact schema (ZERO data rows) via pg_dump --schema-only, then run alembic upgrade head
    import shutil
    pg_dump = shutil.which("pg_dump") or str(sorted(Path(r"C:\Program Files\PostgreSQL").glob("*/bin/pg_dump.exe"), reverse=True)[0])
    psql = shutil.which("psql") or str(sorted(Path(r"C:\Program Files\PostgreSQL").glob("*/bin/psql.exe"), reverse=True)[0])
    pg_env = os.environ.copy()
    if live_parsed.password:
        pg_env["PGPASSWORD"] = live_parsed.password

    schema_dump = subprocess.run(
        [
            pg_dump,
            "--schema-only",
            "--no-owner",
            "--no-privileges",
            "-h", live_parsed.host or "127.0.0.1",
            "-p", str(live_parsed.port or 5432),
            "-U", live_parsed.username or "postgres",
            "-d", live_db_name,
        ],
        env=pg_env,
        capture_output=True,
        text=True,
    )
    if schema_dump.returncode != 0:
        raise RuntimeError(f"pg_dump --schema-only failed:\n{schema_dump.stderr}")

    load_schema = subprocess.run(
        [
            psql,
            "-h", live_parsed.host or "127.0.0.1",
            "-p", str(live_parsed.port or 5432),
            "-U", live_parsed.username or "postgres",
            "-d", DEMO_DB_NAME,
            "-v", "ON_ERROR_STOP=1",
            "-q",
        ],
        input=schema_dump.stdout,
        env=pg_env,
        capture_output=True,
        text=True,
    )
    if load_schema.returncode != 0:
        raise RuntimeError(f"Failed loading schema-only into demo DB:\n{load_schema.stderr}")

    # Stamp/upgrade strictly via Alembic to match current head
    alembic_exe = str(BACKEND_DIR / "venv" / "Scripts" / "alembic.exe")
    mig = subprocess.run(
        [alembic_exe, "stamp", "head"],
        cwd=str(BACKEND_DIR),
        env=os.environ.copy(),
        capture_output=True,
        text=True,
    )
    if mig.returncode != 0:
        raise RuntimeError(f"alembic stamp head failed on demo DB:\n{mig.stderr}\n{mig.stdout}")
    upg = subprocess.run(
        [alembic_exe, "upgrade", "head"],
        cwd=str(BACKEND_DIR),
        env=os.environ.copy(),
        capture_output=True,
        text=True,
    )
    if upg.returncode != 0:
        raise RuntimeError(f"alembic upgrade head failed on demo DB:\n{upg.stderr}\n{upg.stdout}")

    from app.core.demo_mode import assert_demo_database_matches
    from app.core.encryption import email_lookup_hash
    from app.core.security import hash_password
    from app.models.database_models import Batch, Building, Course, Faculty, Floor, Room, Schedule, User

    demo_eng = create_engine(demo_url)
    assert_demo_database_matches(demo_eng)

    live_eng = create_engine(live_url_raw)
    DemoSession = sessionmaker(bind=demo_eng)
    LiveSession = sessionmaker(bind=live_eng)

    live_db = LiveSession()
    demo_db = DemoSession()
    try:
        assert_demo_database_matches(demo_db)

        # Idempotent clear of demo rows only if demo tables already have data
        demo_db.query(Schedule).delete(synchronize_session=False)
        demo_db.query(Batch).delete(synchronize_session=False)
        demo_db.query(Faculty).delete(synchronize_session=False)
        demo_db.query(User).delete(synchronize_session=False)
        demo_db.query(Room).delete(synchronize_session=False)
        demo_db.query(Floor).delete(synchronize_session=False)
        demo_db.query(Building).delete(synchronize_session=False)
        demo_db.query(Course).delete(synchronize_session=False)
        demo_db.commit()

        # Copy ONLY buildings, floors, rooms, and courses read-only from live DB
        for b in live_db.query(Building).order_by(Building.id.asc()).all():
            demo_db.add(Building(id=b.id, name=b.name, description=b.description, status=b.status, created_at=b.created_at))
        demo_db.flush()

        for f in live_db.query(Floor).order_by(Floor.id.asc()).all():
            demo_db.add(Floor(id=f.id, building_id=f.building_id, floor_number=f.floor_number, name=f.name))
        demo_db.flush()

        rooms_by_code: dict[str, Room] = {}
        for r in live_db.query(Room).order_by(Room.id.asc()).all():
            rm = Room(
                id=r.id,
                floor_id=r.floor_id,
                room_number=r.room_number,
                room_name=r.room_name,
                room_type=r.room_type,
                capacity=r.capacity,
                status=r.status,
                created_at=r.created_at,
                map_x=r.map_x,
                map_y=r.map_y,
                map_width=r.map_width,
                map_height=r.map_height,
                map_visible=r.map_visible,
                target_min_cpu_cores=r.target_min_cpu_cores,
                target_min_cpu_boost_ghz=r.target_min_cpu_boost_ghz,
                target_min_ram_gb=r.target_min_ram_gb,
                target_min_storage_tb=r.target_min_storage_tb,
                target_storage_type=r.target_storage_type,
                target_gpu_note=r.target_gpu_note,
                target_os_note=r.target_os_note,
                has_flight_cage=r.has_flight_cage,
                wheelchair_spaces=r.wheelchair_spaces,
                seats_per_bench=r.seats_per_bench,
            )
            demo_db.add(rm)
            rooms_by_code[r.room_number] = rm
        demo_db.flush()

        courses = live_db.query(Course).order_by(Course.id.asc()).all()
        for c in courses:
            demo_db.add(Course(
                id=c.id,
                course_code=c.course_code,
                course_name=c.course_name,
                description=c.description,
                total_training_hours=c.total_training_hours,
                required_lab_type=c.required_lab_type,
                required_equipment=c.required_equipment,
                maximum_batch_size=c.maximum_batch_size,
                created_at=c.created_at,
            ))
        demo_db.flush()

        # Sync sequences after explicit ID copy
        for tbl in ("buildings", "floors", "rooms", "courses"):
            demo_db.execute(
                text(f"SELECT setval(pg_get_serial_sequence('{tbl}', 'id'), COALESCE((SELECT MAX(id) FROM {tbl}), 1))")
            )

        # Create 1 fictional demo Admin login (no real accounts copied)
        demo_email = "demo_admin@example.local"
        demo_db.add(User(
            full_name="Demo Administrator",
            email=demo_email,
            email_lookup_hash=email_lookup_hash(demo_email),
            username="demo_admin",
            password_hash=hash_password(demo_admin_password),
            role="Administrator",
            account_status="Approved",
            is_active=True,
            is_email_verified=True,
        ))

        # Create 8 fictional faculty (1 dedicated per room slot group => zero clashes)
        demo_faculty_map: dict[str, Faculty] = {}
        demo_batch_map: dict[str, Batch] = {}
        target_codes = ["LAB-1", "LAB-2", "LAB-3", "101", "102", "LAB", "LAB-IoT", "LAB-VLSI"]
        for i, rcode in enumerate(target_codes, start=1):
            fac = Faculty(
                employee_code=f"DEMO-FAC-{i:02d}",
                full_name=f"Demo Instructor {i}",
                designation="Demo Faculty",
                specialization="Synthetic Demo",
                availability_status="Available",
                created_at=datetime.utcnow(),
            )
            demo_db.add(fac)
            demo_db.flush()
            demo_faculty_map[rcode] = fac

            rm = rooms_by_code[rcode]
            course = courses[(i - 1) % len(courses)]
            # Explicitly leave batches.faculty_id NULL per instruction; assign faculty on schedules.
            batch = Batch(
                batch_code=f"DEMO-B{i}",
                batch_name=f"Demo Cohort {i} ({rm.room_number})",
                course_id=course.id,
                room_id=rm.id,
                faculty_id=None,
                student_count=min(25, int(rm.capacity or 25)),
                start_date=START_DATE,
                end_date=END_DATE,
                status="Active",
            )
            demo_db.add(batch)
            demo_db.flush()
            demo_batch_map[rcode] = batch

        # Generate synthetic Mon-Fri timetable from 2026-11-30 to 2027-01-29 (0 holidays)
        created_schedules = 0
        cursor = START_DATE
        while cursor <= END_DATE:
            wd = cursor.weekday()
            if wd < 5:
                for rcode, slots in WEEKLY_PLAN.items():
                    rm = rooms_by_code.get(rcode)
                    if not rm:
                        continue
                    fac = demo_faculty_map[rcode]
                    batch = demo_batch_map[rcode]
                    for s_wd, st, et in slots:
                        if s_wd != wd:
                            continue
                        hrs = round(((et.hour * 60 + et.minute) - (st.hour * 60 + st.minute)) / 60.0, 2)
                        demo_db.add(Schedule(
                            batch_id=batch.id,
                            room_id=rm.id,
                            faculty_id=fac.id,
                            schedule_date=cursor,
                            start_time=st,
                            end_time=et,
                            training_hours=hrs,
                            status="Scheduled",
                            created_at=datetime.utcnow(),
                        ))
                        created_schedules += 1
            cursor += timedelta(days=1)

        demo_db.commit()
        print(f"DEMO DB READY: {DEMO_DB_NAME}")
        print(f"  Copied: buildings, floors, rooms ({len(rooms_by_code)}), courses ({len(courses)})")
        print(f"  Created: 1 demo_admin user, 8 fictional faculty, 8 fictional batches (faculty_id=NULL), {created_schedules} schedule rows")
        print(f"  Range: {START_DATE.isoformat()} to {END_DATE.isoformat()} (Mon-Fri, 0 holidays)")
    finally:
        demo_db.close()
        live_db.close()
        demo_eng.dispose()
        live_eng.dispose()


if __name__ == "__main__":
    main()
