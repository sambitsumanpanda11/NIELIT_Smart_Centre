"""
Isolated temporary-DB test verifying that attendance punches (ENTRY & EXIT)
are rejected for ALL non-teaching rooms (using shared is_teaching_room(), zero hardcoded IDs),
and still succeed for all teaching classrooms and labs.

Verifies:
- HTTP POST /biometrics/punch returns 400 for ENTRY and EXIT on every non-teaching room.
- process_attendance_event() returns status="error" for ENTRY and EXIT on every non-teaching room.
- mqtt_service.on_message() logs a warning and returns cleanly (no retry, no crash).
- Rejected punches do NOT change attendance_logs, pc_occupancy_sessions, or student_presence.
- Teaching rooms (classrooms & labs, including Drone Lab) still accept ENTRY and EXIT.
"""

import json
import os
import sys
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from tests.temp_db_helper import abort_if_live_db, isolated_temp_db


def _latest_backup() -> Path:
    return sorted((BASE_DIR / "backups").glob("*.sql"))[-1]


def run_tests():
    admin_password = os.environ.get("SEED_ADMIN_PASSWORD", "NielitAdmin@2026")

    with isolated_temp_db("nielit_smart_centre_nonteach_punch_test", seed_sql=_latest_backup()):
        from fastapi.testclient import TestClient
        from app.core.room_classification import is_teaching_room
        from app.core.security import hash_password
        from app.database import SessionLocal
        from app.main import app
        from app.models.database_models import AttendanceLog, PcOccupancySession, Room, User
        from app.routers.biometrics import process_attendance_event, student_presence
        from app.services import mqtt_service

        db = SessionLocal()
        try:
            abort_if_live_db(db)
            adm = (
                db.query(User).filter(User.username == "fac-001").first()
                or db.query(User).filter(User.role.ilike("%admin%")).first()
            )
            adm.password_hash = hash_password(admin_password)
            adm.account_status = "Approved"
            adm.is_active = True
            adm.is_email_verified = True
            adm_user = adm.username
            db.commit()

            all_rooms = db.query(Room).filter(Room.status == "Active").order_by(Room.id.asc()).all()
            non_teaching = [r for r in all_rooms if not is_teaching_room(r.room_type)]
            teaching = [r for r in all_rooms if is_teaching_room(r.room_type)]
            assert len(non_teaching) == 6, f"Expected 6 non-teaching rooms, got {len(non_teaching)}"
            assert len(teaching) >= 6

            att_before = db.query(AttendanceLog).count()
            occ_before = db.query(PcOccupancySession).count()
        finally:
            db.close()

        client = TestClient(app)
        login = client.post("/auth/login", json={"identifier": adm_user, "password": admin_password})
        assert login.status_code == 200, login.text
        hdr = {"Authorization": f"Bearer {login.json()['access_token']}"}

        test_student = f"NT-GUARD-{uuid4().hex[:8].upper()}"
        presence_snapshot = dict(student_presence)

        # 1. HTTP 400 and process_attendance_event error for ENTRY & EXIT on ALL 6 non-teaching rooms
        for rm in non_teaching:
            for ptype in ("ENTRY", "EXIT"):
                resp = client.post(
                    "/biometrics/punch",
                    json={
                        "student_id": test_student,
                        "student_name": "Non Teaching Guard Test",
                        "room_id": rm.id,
                        "punch_type": ptype,
                        "event_id": str(uuid4()),
                        "timestamp": datetime.now().isoformat(),
                    },
                    headers=hdr,
                )
                assert resp.status_code == 400, (
                    f"Expected 400 for {rm.room_number} ({rm.room_type}) {ptype}, got {resp.status_code}: {resp.text}"
                )

                direct = process_attendance_event({
                    "student_id": test_student,
                    "student_name": "Non Teaching Guard Test",
                    "room_code": rm.room_number,
                    "punch_type": ptype,
                    "event_id": str(uuid4()),
                    "timestamp": datetime.now().isoformat(),
                })
                assert direct["status"] == "error", f"Expected error for {rm.room_number} {ptype}, got {direct}"
        print(f"[PASS] 1. All {len(non_teaching)} non-teaching rooms reject ENTRY & EXIT (HTTP 400 + direct error)")

        # 2. MQTT consumer logs warning and carries on without crash or retry
        warnings = []
        fake_msg = SimpleNamespace(
            topic="nielit/smartcentre/attendance",
            payload=json.dumps({
                "student_id": test_student,
                "student_name": "Non Teaching Guard Test",
                "room_code": non_teaching[0].room_number,
                "punch_type": "ENTRY",
                "event_id": str(uuid4()),
                "timestamp": datetime.now().isoformat(),
            }).encode("utf-8"),
        )
        with patch.object(mqtt_service.logger, "warning", side_effect=lambda *a, **k: warnings.append(a)):
            mqtt_service.on_message(None, None, fake_msg)
        assert len(warnings) >= 1, "Expected MQTT consumer to log a warning for rejected non-teaching punch."
        print("[PASS] 2. MQTT consumer logs warning and returns cleanly (no retry, no crash)")

        # 3. Verify zero side effects in DB and student_presence
        db = SessionLocal()
        try:
            assert db.query(AttendanceLog).count() == att_before
            assert db.query(PcOccupancySession).count() == occ_before
            assert student_presence == presence_snapshot
        finally:
            db.close()
        print("[PASS] 3. Zero changes to attendance_logs, pc_occupancy_sessions, or student_presence")

        # 4. Confirm teaching classrooms and labs still work (ENTRY + EXIT)
        for rm in teaching:
            r_in = client.post(
                "/biometrics/punch",
                json={
                    "student_id": test_student,
                    "student_name": "Teaching Room Ok Test",
                    "room_id": rm.id,
                    "punch_type": "ENTRY",
                    "event_id": str(uuid4()),
                    "timestamp": datetime.now().isoformat(),
                },
                headers=hdr,
            )
            assert r_in.status_code == 200, f"ENTRY failed for teaching room {rm.room_number}: {r_in.text}"
            r_out = client.post(
                "/biometrics/punch",
                json={
                    "student_id": test_student,
                    "student_name": "Teaching Room Ok Test",
                    "room_id": rm.id,
                    "punch_type": "EXIT",
                    "event_id": str(uuid4()),
                    "timestamp": datetime.now().isoformat(),
                },
                headers=hdr,
            )
            assert r_out.status_code == 200, f"EXIT failed for teaching room {rm.room_number}: {r_out.text}"
        print(f"[PASS] 4. All {len(teaching)} teaching classrooms and labs still accept ENTRY & EXIT")

        print("\nALL 4 NON-TEACHING PUNCH GUARD TESTS PASSED!")


if __name__ == "__main__":
    run_tests()
