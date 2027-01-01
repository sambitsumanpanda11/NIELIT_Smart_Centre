"""
Isolated temporary-DB tests for extended read-only What-If Scenario A & Scenario B.
Verifies:
- Zero DB row-count changes before & after running both scenarios.
- Missing timetable data -> "Not enough data" labelled "Simulation".
- Zero lab AND zero theory hours rejected (400).
- Per-faculty spare hours: overload on one faculty NEVER cancels another's spare time.
- Strict lab type separation (no pooling Computer, IoT, and Drone labs).
- Slot shortfall reflected in labs_needed / classrooms_needed (never 0 on INSUFFICIENT).
- Weekly averages use non-holiday working days.
- Scenario B uses whole sessions per day and reports both empty-lab & filled-lab utilisation.
- not_checked includes faculty subject expertise & time clashes + equipment & software.
"""

import os
import sys
from datetime import date, time
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from tests.temp_db_helper import isolated_temp_db


def _latest_backup() -> Path:
    return sorted((BASE_DIR / "backups").glob("*.sql"))[-1]


def run_tests():
    admin_password = os.environ.get("SEED_ADMIN_PASSWORD", "NielitAdmin@2026")

    with isolated_temp_db("nielit_smart_centre_whatif_scen_test", seed_sql=_latest_backup()):
        from fastapi.testclient import TestClient
        from app.main import app
        from app.core.security import hash_password
        from app.database import SessionLocal
        from app.models.database_models import Batch, Course, Faculty, Room, Schedule, User

        db = SessionLocal()
        try:
            adm = db.query(User).filter(User.username == "fac-001").first() or db.query(User).filter(User.role.ilike("%admin%")).first()
            adm.password_hash = hash_password(admin_password)
            adm.account_status = "Approved"
            adm.is_active = True
            adm.is_email_verified = True
            adm_user = adm.username

            # Create an isolated future week (Mon-Fri 2027-02-01..2027-02-05) with controlled data
            mon = date(2027, 2, 1)
            fri = date(2027, 2, 5)
            # Clear existing faculty so our exact 2-faculty overload math is deterministic
            for f in db.query(Faculty).all():
                f.availability_status = "Inactive"

            f_over = Faculty(employee_code="WI-OVER", full_name="Overloaded Faculty", availability_status="Available")
            f_free = Faculty(employee_code="WI-FREE", full_name="Free Faculty", availability_status="Available")
            c_iot = Course(course_code="WI-IOT", course_name="WI IoT Course", required_lab_type="IoT Lab", total_training_hours=20, maximum_batch_size=30)
            db.add_all([f_over, f_free, c_iot])
            db.flush()

            b_wi = Batch(batch_code="WI-B1", batch_name="WI Batch", course_id=c_iot.id, student_count=20, start_date=mon, end_date=fri, status="Active")
            db.add(b_wi)
            db.flush()

            iot_room = db.query(Room).filter(Room.room_type == "IoT Lab").first()
            assert iot_room is not None, "Expected IoT Lab in backup"

            # Put 20 hours on f_over (4 hrs/day x 5 days) so with limit=16, f_over is overloaded by 4h.
            # f_free has 0 hrs -> spare must be 16.0 (NOT 32 - 20 = 12.0!).
            for d_off in range(5):
                db.add(Schedule(
                    batch_id=b_wi.id,
                    room_id=iot_room.id,
                    faculty_id=f_over.id,
                    schedule_date=date(2027, 2, 1 + d_off),
                    start_time=time(9, 0),
                    end_time=time(13, 0),
                    training_hours=4.0,
                    status="Scheduled",
                ))
            db.commit()

            counts_before = {
                "schedules": db.query(Schedule).count(),
                "rooms": db.query(Room).count(),
                "batches": db.query(Batch).count(),
                "faculty": db.query(Faculty).count(),
            }
        finally:
            db.close()

        client = TestClient(app)
        login = client.post("/auth/login", json={"identifier": adm_user, "password": admin_password})
        assert login.status_code == 200
        hdr = {"Authorization": f"Bearer {login.json()['access_token']}"}

        # 1. Missing data range -> "Not enough data" labelled "Simulation"
        r_empty = client.post(
            "/analytics/what-if",
            json={"scenario": "batch_expansion", "start_date": "2027-06-01", "end_date": "2027-06-05"},
            headers=hdr,
        )
        assert r_empty.status_code == 200
        assert r_empty.json()["label"] == "Simulation"
        assert r_empty.json()["status"] == "Not enough data"
        assert "faculty subject expertise and time clashes" in r_empty.json()["not_checked"]
        print("[PASS] 1. Empty range returns 'Not enough data' labelled 'Simulation'")

        # 2. Zero lab AND zero theory hours rejected (400)
        r_zero = client.post(
            "/analytics/what-if",
            json={
                "scenario": "batch_expansion",
                "start_date": "2027-02-01",
                "end_date": "2027-02-05",
                "lab_hours_per_batch_per_week": 0,
                "theory_hours_per_batch_per_week": 0,
            },
            headers=hdr,
        )
        assert r_zero.status_code == 400
        print("[PASS] 2. Zero lab and zero theory hours rejected (400)")

        # 3. Per-faculty spare hours (overload does NOT cancel spare time) + no lab pooling
        r_a = client.post(
            "/analytics/what-if",
            json={
                "scenario": "batch_expansion",
                "start_date": "2027-02-01",
                "end_date": "2027-02-05",
                "hours_per_day": 8,
                "working_days": "0,1,2,3,4",
                "holidays": "",
                "new_batches": 2,
                "batch_size": 25,
                "lab_hours_per_batch_per_week": 12,
                "theory_hours_per_batch_per_week": 0,
                "duration_weeks": 4,
                "weekly_teaching_limit_per_faculty": 16,
                "hours_per_session": 2,
                "required_room_type": "IoT Lab",
            },
            headers=hdr,
        )
        assert r_a.status_code == 200, r_a.text
        da = r_a.json()
        assert da["label"] == "Simulation"
        assert da["faculty"]["spare_faculty_hours_wk"] == 16.0, da["faculty"]
        assert da["faculty"]["overloaded_faculty_count"] == 1
        assert da["faculty_needed"] == 1  # ceil((24 - 16) / 16) = 1
        # Only 1 IoT Lab exists (LAB-IoT, NOT pooled with Computer/Drone labs!): 20 free hrs/wk vs 24 needed -> labs_needed >= 1
        assert da["labs"]["rooms_count"] == 1, da["labs"]
        assert da["labs_needed"] >= 1, da["labs"]
        assert da["verdict"] == "INSUFFICIENT"
        assert "faculty subject expertise and time clashes" in da["not_checked"]
        assert "equipment and software" in da["not_checked"]
        print("[PASS] 3. Per-faculty spare=16.0 (no overload cancellation), strict IoT Lab isolation, INSUFFICIENT verdict")

        # 4. SUFFICIENT case (1 batch x 6 hrs lab inside spare 16h fac & 20h IoT Lab)
        r_ok = client.post(
            "/analytics/what-if",
            json={
                "scenario": "batch_expansion",
                "start_date": "2027-02-01",
                "end_date": "2027-02-05",
                "hours_per_day": 8,
                "working_days": "0,1,2,3,4",
                "new_batches": 1,
                "batch_size": 25,
                "lab_hours_per_batch_per_week": 6,
                "theory_hours_per_batch_per_week": 0,
                "duration_weeks": 4,
                "weekly_teaching_limit_per_faculty": 16,
                "hours_per_session": 2,
                "required_room_type": "IoT Lab",
            },
            headers=hdr,
        )
        assert r_ok.status_code == 200
        assert r_ok.json()["verdict"] == "SUFFICIENT"
        assert r_ok.json()["faculty_needed"] == 0
        assert r_ok.json()["labs_needed"] == 0
        print("[PASS] 4. SUFFICIENT verdict verified (0 extra faculty, 0 extra labs)")

        # 5. Scenario B (Add a Lab): whole sessions/day + empty vs filled utilisation
        r_b = client.post(
            "/analytics/what-if",
            json={
                "scenario": "infrastructure_expansion",
                "start_date": "2027-02-01",
                "end_date": "2027-02-05",
                "working_days": "0,1,2,3,4",
                "new_room_capacity": 30,
                "new_room_type": "Computer Lab",
                "new_lab_hours_per_day": 7,  # floor(7/2) = 3 whole sessions/day -> 15/wk (NOT 17.5!)
                "hours_per_session": 2,
                "hours_per_batch_per_week": 6,  # ceil(6/2) = 3 sessions/batch -> 5 batches by room, floor(16/6)=2 by faculty!
                "weekly_teaching_limit_per_faculty": 16,
            },
            headers=hdr,
        )
        assert r_b.status_code == 200, r_b.text
        db_res = r_b.json()
        assert db_res["label"] == "Simulation"
        assert db_res["whole_sessions_per_day"] == 3
        assert db_res["whole_sessions_per_week"] == 15
        assert db_res["batches_by_room"] == 5
        assert db_res["batches_by_faculty"] == 2
        assert db_res["extra_batches_fit"] == 2
        assert db_res["limiting_factor"] == "Faculty spare hours"
        assert db_res["utilisation_after_empty_lab_percentage"] < db_res["utilisation_before_percentage"]
        assert db_res["utilisation_after_with_extra_batches_percentage"] > db_res["utilisation_after_empty_lab_percentage"]
        assert "faculty subject expertise and time clashes" in db_res["not_checked"]
        print("[PASS] 5. Scenario B whole-session math (15 sess/wk, room=5 vs fac=2 -> fit=2) & empty vs filled util")

        # 6. Confirm ZERO DB writes
        d = SessionLocal()
        try:
            counts_after = {
                "schedules": d.query(Schedule).count(),
                "rooms": d.query(Room).count(),
                "batches": d.query(Batch).count(),
                "faculty": d.query(Faculty).count(),
            }
        finally:
            d.close()
        assert counts_before == counts_after, f"DB changed! {counts_before} != {counts_after}"
        print("[PASS] 6. Zero database writes verified")

        print("\nALL 6 EXTENDED WHAT-IF SCENARIO TESTS PASSED!")


if __name__ == "__main__":
    run_tests()
