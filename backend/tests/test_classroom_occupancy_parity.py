"""
Verification test: ENTRY and EXIT parity across every active teaching room
(including Classroom 101, Classroom 102, LAB-1, LAB-2, LAB-3, LAB-VLSI, LAB-IoT, and Drone Lab).

Uses isolated_temp_db (built/upgraded via Alembic from latest backup) and in-process
FastAPI TestClient. Aborts immediately if connected to the live database.
All original assertions are preserved.
"""

import os
import sys
from datetime import datetime
from pathlib import Path
from uuid import uuid4

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from tests.temp_db_helper import abort_if_live_db, isolated_temp_db


def _latest_backup() -> Path:
    return sorted((BASE_DIR / "backups").glob("*.sql"))[-1]


def test_entry_exit_parity_all_active_rooms():
    admin_password = os.environ.get("SEED_ADMIN_PASSWORD", "NielitAdmin@2026")

    with isolated_temp_db("nielit_smart_centre_parity_test", seed_sql=_latest_backup()):
        from fastapi.testclient import TestClient
        from app.core.room_classification import is_teaching_room
        from app.core.security import hash_password
        from app.database import SessionLocal
        from app.main import app
        from app.models.database_models import AttendanceLog, PcOccupancySession, Room, Student, User
        from app.routers.biometrics import process_attendance_event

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
        finally:
            db.close()

        client = TestClient(app)
        login = client.post("/auth/login", json={"identifier": adm_user, "password": admin_password})
        assert login.status_code == 200, login.text
        headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

        def _room_present_map():
            resp = client.get("/biometrics/classes-attendance", headers=headers)
            assert resp.status_code == 200, resp.text
            data = resp.json()
            return {
                row["room_id"]: row["students_present"]
                for row in data.get("classes", [])
            }

        db = SessionLocal()
        test_student_id = f"PARITY-{uuid4().hex[:8].upper()}"
        created_event_ids = []

        try:
            abort_if_live_db(db)

            rooms = (
                db.query(Room)
                .filter(Room.status == "Active")
                .order_by(Room.id.asc())
                .all()
            )
            assert len(rooms) > 0, "Expected at least one Active room in PostgreSQL."

            # Confirm Drone Lab and Classrooms are included in the room list
            codes = {r.room_number for r in rooms}
            assert "101" in codes and "102" in codes, f"Expected classrooms 101 & 102, got {codes}"

            # Check teaching rooms ONLY, and assert non-teaching rooms are ABSENT from classes-attendance
            target_rooms = [r for r in rooms if is_teaching_room(r.room_type)]
            non_teaching_rooms = [r for r in rooms if not is_teaching_room(r.room_type)]
            present_map = _room_present_map()
            for ntr in non_teaching_rooms:
                assert ntr.id not in present_map, (
                    f"Non-teaching room {ntr.room_number} (id={ntr.id}, type={ntr.room_type}) "
                    f"must NOT appear in classes-attendance!"
                )
            assert any((r.room_name or "").lower().find("drone") >= 0 for r in target_rooms), (
                "Expected Drone Lab to be included in parity test."
            )

            for room in target_rooms:
                before = _room_present_map()[room.id]
                entry_id = str(uuid4())
                exit_id = str(uuid4())
                created_event_ids.extend([entry_id, exit_id])

                in_res = process_attendance_event(
                    {
                        "event_id": entry_id,
                        "student_id": test_student_id,
                        "student_name": "Parity Verification Student",
                        "room_id": room.room_number,
                        "punch_type": "ENTRY",
                        "timestamp": datetime.now().isoformat(),
                    },
                    db=db,
                )
                assert in_res["status"] == "success", f"ENTRY failed for {room.room_number}: {in_res}"

                after_in = _room_present_map()[room.id]
                assert after_in == before + 1, (
                    f"Room {room.room_number} (id={room.id}) ENTRY mismatch: "
                    f"before={before}, after_in={after_in}"
                )

                out_res = process_attendance_event(
                    {
                        "event_id": exit_id,
                        "student_id": test_student_id,
                        "student_name": "Parity Verification Student",
                        "room_id": room.room_number,
                        "punch_type": "EXIT",
                        "timestamp": datetime.now().isoformat(),
                    },
                    db=db,
                )
                assert out_res["status"] == "success", f"EXIT failed for {room.room_number}: {out_res}"

                after_out = _room_present_map()[room.id]
                assert after_out == before, (
                    f"Room {room.room_number} (id={room.id}) EXIT mismatch: "
                    f"before={before}, after_out={after_out}"
                )
        finally:
            db.query(PcOccupancySession).filter(
                PcOccupancySession.student_id == test_student_id
            ).delete(synchronize_session=False)
            if created_event_ids:
                db.query(AttendanceLog).filter(
                    AttendanceLog.student_id == test_student_id
                ).delete(synchronize_session=False)
            db.query(Student).filter(
                Student.student_id == test_student_id
            ).delete(synchronize_session=False)
            db.commit()
            db.close()


if __name__ == "__main__":
    test_entry_exit_parity_all_active_rooms()
    print("PASS: ENTRY/EXIT occupancy parity verified for all active classrooms and labs (including Drone Lab).")
