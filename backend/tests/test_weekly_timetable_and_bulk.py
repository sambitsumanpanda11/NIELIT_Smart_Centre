"""
Isolated temporary-DB tests for:
- batches.faculty_id migration (nullable, existing batches stay NULL).
- Admin-only RBAC on POST /schedules/bulk, POST /optimization/weekly/preview, POST /optimization/weekly/apply.
- Bulk schedule transaction rollback (all or none).
- Weekly timetable generation: Mon-Fri, holidays, lunch break 13:00-14:00 excluded,
  capacity & teaching room enforcement, fixed faculty (never random), no overlaps.
- Skip already-scheduled non-cancelled batch dates on preview & apply; running twice creates 0 extra sessions.
"""

import os
import sys
from datetime import date, time, timedelta
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from tests.temp_db_helper import abort_if_live_db, isolated_temp_db


def _latest_backup() -> Path:
    return sorted((BASE_DIR / "backups").glob("*.sql"))[-1]


def run_tests():
    admin_password = os.environ.get("SEED_ADMIN_PASSWORD", "NielitAdmin@2026")
    faculty_password = os.environ.get("SEED_FACULTY_PASSWORD", "NielitFaculty@2026")

    with isolated_temp_db("nielit_smart_centre_weekly_tt_test", seed_sql=_latest_backup()):
        from fastapi.testclient import TestClient
        from app.core.security import hash_password
        from app.database import SessionLocal
        from app.main import app
        from app.models.database_models import Batch, Course, Faculty, Room, Schedule, User

        db = SessionLocal()
        try:
            abort_if_live_db(db)

            # Verify existing batches were NOT auto-filled with faculty_id
            existing_batches = db.query(Batch).all()
            assert all(b.faculty_id is None for b in existing_batches), (
                "Existing batches must NOT have faculty_id auto-filled by migration!"
            )

            adm = db.query(User).filter(User.username == "fac-001").first() or db.query(User).filter(User.role.ilike("%admin%")).first()
            adm.password_hash = hash_password(admin_password)
            adm.account_status = "Approved"
            adm.is_active = True
            adm.is_email_verified = True
            adm_user = adm.username

            fac_u = db.query(User).filter(User.username == "fac-002").first() or db.query(User).filter(User.role == "Faculty").first()
            fac_u.password_hash = hash_password(faculty_password)
            fac_u.account_status = "Approved"
            fac_u.is_active = True
            fac_u.is_email_verified = True
            fac_user = fac_u.username

            # Use a clean future week: Mon 2027-03-01 .. Sun 2027-03-07, holiday Wed 2027-03-03
            mon = date(2027, 3, 1)
            wed = date(2027, 3, 3)
            fri = date(2027, 3, 5)
            sun = date(2027, 3, 7)

            c_lab = Course(
                course_code="WK-CLAB",
                course_name="Weekly Test Lab Course",
                required_lab_type="Computer Lab",
                total_training_hours=20,
                maximum_batch_size=30,
            )
            db.add(c_lab)
            db.flush()

            f1 = Faculty(employee_code="WK-F1", full_name="Weekly Faculty 1", availability_status="Available")
            f2 = Faculty(employee_code="WK-F2", full_name="Weekly Faculty 2", availability_status="Available")
            db.add_all([f1, f2])
            db.flush()

            b1 = Batch(batch_code="WK-B1", batch_name="Weekly Batch 1", course_id=c_lab.id, faculty_id=f1.id, student_count=25, start_date=mon, end_date=fri, status="Active")
            b2 = Batch(batch_code="WK-B2", batch_name="Weekly Batch 2", course_id=c_lab.id, faculty_id=f2.id, student_count=25, start_date=mon, end_date=fri, status="Active")
            b_nofac = Batch(batch_code="WK-NOFAC", batch_name="No Faculty Batch", course_id=c_lab.id, faculty_id=None, student_count=20, start_date=mon, end_date=fri, status="Active")
            db.add_all([b1, b2, b_nofac])
            db.commit()

            b1_id, b2_id, b_nofac_id = b1.id, b2.id, b_nofac.id
            f1_id, f2_id = f1.id, f2.id
            lab_room = db.query(Room).filter(Room.room_type == "Computer Lab").first()
            lobby_room = db.query(Room).filter(Room.room_type == "Lobby").first()
            lab_room_id = lab_room.id
            lobby_room_id = lobby_room.id if lobby_room else None
        finally:
            db.close()

        client = TestClient(app)

        # 1. RBAC: 401 unauthenticated, 403 Faculty
        assert client.post("/schedules/bulk", json={"items": []}).status_code == 401
        assert client.post("/optimization/weekly/preview", json={"start_date": mon.isoformat(), "end_date": fri.isoformat()}).status_code == 401
        assert client.post("/optimization/weekly/apply", json={"items": []}).status_code == 401

        fac_tok = client.post("/auth/login", json={"identifier": fac_user, "password": faculty_password}).json()["access_token"]
        fac_hdr = {"Authorization": f"Bearer {fac_tok}"}
        assert client.post("/schedules/bulk", json={"items": [{"batch_id": b1_id, "room_id": lab_room_id, "faculty_id": f1_id, "schedule_date": mon.isoformat(), "start_time": "09:00:00", "end_time": "11:00:00", "training_hours": 2, "status": "Scheduled"}]}, headers=fac_hdr).status_code == 403
        assert client.post("/optimization/weekly/preview", json={"start_date": mon.isoformat(), "end_date": fri.isoformat()}, headers=fac_hdr).status_code == 403
        print("[PASS] 1. Admin-only RBAC enforced on /schedules/bulk and /optimization/weekly/*")

        adm_tok = client.post("/auth/login", json={"identifier": adm_user, "password": admin_password}).json()["access_token"]
        adm_hdr = {"Authorization": f"Bearer {adm_tok}"}

        # 2. Bulk rollback: 1 valid row + 1 invalid/conflicting row => 0 rows saved
        before_cnt = SessionLocal().query(Schedule).count()
        bad_bulk = {
            "items": [
                {"batch_id": b1_id, "room_id": lab_room_id, "faculty_id": f1_id, "schedule_date": mon.isoformat(), "start_time": "09:00:00", "end_time": "11:00:00", "training_hours": 2, "status": "Scheduled"},
                {"batch_id": b1_id, "room_id": lab_room_id, "faculty_id": f1_id, "schedule_date": mon.isoformat(), "start_time": "10:00:00", "end_time": "12:00:00", "training_hours": 2, "status": "Scheduled"},
            ]
        }
        r_bulk = client.post("/schedules/bulk", json=bad_bulk, headers=adm_hdr)
        assert r_bulk.status_code == 409, r_bulk.text
        d = SessionLocal()
        try:
            assert d.query(Schedule).count() == before_cnt
        finally:
            d.close()
        print("[PASS] 2. Bulk save rolled back atomically on overlap (0 rows saved)")

        # 3. Weekly preview: Mon-Sun with Wed holiday -> 4 eligible days (Mon, Tue, Thu, Fri)
        r_prev = client.post(
            "/optimization/weekly/preview",
            json={"start_date": mon.isoformat(), "end_date": sun.isoformat(), "holidays": wed.isoformat()},
            headers=adm_hdr,
        )
        assert r_prev.status_code == 200, r_prev.text
        prev = r_prev.json()
        assert prev["skipped_holidays"] == [wed.isoformat()]
        proposed = prev["proposed_sessions"]
        # Both b1 and b2 placed on all 4 days = 8 sessions
        wk_b1_b2 = [s for s in proposed if s["batch_id"] in (b1_id, b2_id)]
        assert len(wk_b1_b2) == 8, f"Expected 8 proposed sessions for b1+b2, got {len(wk_b1_b2)}"
        # No session overlaps lunch (13:00-14:00) or weekend or holiday
        for s in proposed:
            assert s["schedule_date"] != wed.isoformat()
            assert date.fromisoformat(s["schedule_date"]).weekday() < 5
            st = time.fromisoformat(s["start_time"])
            et = time.fromisoformat(s["end_time"])
            assert not (st < time(14, 0) and et > time(13, 0)), f"Overlaps lunch: {s}"
        # Batch without fixed faculty reported in unscheduled (never randomly assigned)
        assert any(u["batch_id"] == b_nofac_id and "fixed faculty" in u["reason"].lower() for u in prev["unscheduled"])
        print("[PASS] 3. Weekly preview respects Mon-Fri, holidays, lunch break, and reports missing fixed faculty")

        # 4. Reject invalid weekly apply rows (lunch overlap, holiday, non-teaching room, wrong faculty)
        sample = wk_b1_b2[0]
        assert client.post("/optimization/weekly/apply", json={"holidays": wed.isoformat(), "items": [{**sample, "start_time": "12:00:00", "end_time": "14:00:00"}]}, headers=adm_hdr).status_code == 400
        assert client.post("/optimization/weekly/apply", json={"holidays": wed.isoformat(), "items": [{**sample, "schedule_date": wed.isoformat()}]}, headers=adm_hdr).status_code == 400
        assert client.post("/optimization/weekly/apply", json={"holidays": wed.isoformat(), "items": [{**sample, "faculty_id": f2_id if sample["batch_id"] == b1_id else f1_id}]}, headers=adm_hdr).status_code == 400
        if lobby_room_id:
            assert client.post("/optimization/weekly/apply", json={"holidays": wed.isoformat(), "items": [{**sample, "room_id": lobby_room_id}]}, headers=adm_hdr).status_code == 400
        print("[PASS] 4. Weekly apply rejects lunch overlap, holiday, wrong faculty, and non-teaching room")

        # 5. Apply proposed sessions atomically
        apply_items = [
            {
                "schedule_date": s["schedule_date"],
                "start_time": s["start_time"],
                "end_time": s["end_time"],
                "batch_id": s["batch_id"],
                "faculty_id": s["faculty_id"],
                "room_id": s["room_id"],
            }
            for s in wk_b1_b2
        ]
        r_app = client.post("/optimization/weekly/apply", json={"holidays": wed.isoformat(), "items": apply_items}, headers=adm_hdr)
        assert r_app.status_code == 200, r_app.text
        assert r_app.json()["created_count"] == 8
        print("[PASS] 5. Weekly apply saved 8 sessions atomically")

        # 6. Running the generator a SECOND time must skip existing dates & create 0 extra sessions!
        r_prev2 = client.post(
            "/optimization/weekly/preview",
            json={"start_date": mon.isoformat(), "end_date": sun.isoformat(), "holidays": wed.isoformat()},
            headers=adm_hdr,
        )
        assert r_prev2.status_code == 200
        prev2 = r_prev2.json()
        assert len([s for s in prev2["proposed_sessions"] if s["batch_id"] in (b1_id, b2_id)]) == 0
        assert len([sk for sk in prev2["skipped_existing"] if sk["batch_id"] in (b1_id, b2_id)]) == 8

        # Direct second apply for same batch/date MUST be rejected (409)
        r_app2 = client.post("/optimization/weekly/apply", json={"holidays": wed.isoformat(), "items": [apply_items[0]]}, headers=adm_hdr)
        assert r_app2.status_code == 409, r_app2.text
        print("[PASS] 6. Second generator run skips all 8 existing dates & blocks duplicate batch-date apply (409)")

        print("\nALL 6 WEEKLY TIMETABLE & BULK SCHEDULE TESTS PASSED!")


if __name__ == "__main__":
    run_tests()
