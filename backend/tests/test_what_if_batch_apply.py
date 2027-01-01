"""
Isolated temporary-DB integration tests for safe What-If Batch Expansion Apply & Undo.
Tests RBAC, strict required_lab_type mapping, date bounds, daily window, holidays,
working days, session length, sessions/week, atomic rollback, duplicate idempotency_key,
two simultaneous concurrent applies (shared PostgreSQL advisory lock), and Undo skipping
past/completed classes.
"""

import os
import sys
import threading
import uuid
from datetime import date, datetime, time, timedelta
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from tests.temp_db_helper import isolated_temp_db


def _latest_backup() -> Path:
    return sorted((BASE_DIR / "backups").glob("*.sql"))[-1]


def _next_weekday(start: date, weekday: int) -> date:
    d = start
    while d.weekday() != weekday:
        d += timedelta(days=1)
    return d


def run_tests():
    admin_password = os.environ.get("SEED_ADMIN_PASSWORD", "NielitAdmin@2026")
    faculty_password = os.environ.get("SEED_FACULTY_PASSWORD", "NielitFaculty@2026")

    with isolated_temp_db("nielit_smart_centre_whatif_apply_test", seed_sql=_latest_backup()):
        from fastapi.testclient import TestClient
        from app.main import app
        from app.core.security import hash_password
        from app.core.scheduling_rules import now_ist
        from app.database import SessionLocal
        from app.models.database_models import Batch, Course, Faculty, Room, Schedule, TimetableApplyBatch, User

        db = SessionLocal()
        try:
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

            # Create future test course (Computer Lab), unmatched VLSI course, batch, and faculty fixtures
            today = now_ist().date()
            next_mon = _next_weekday(today + timedelta(days=7), 0)
            next_fri = next_mon + timedelta(days=4)

            c_lab = Course(
                course_code="TEST-CLAB-APPLY",
                course_name="Test Computer Lab Course",
                required_lab_type="Computer Lab",
                total_training_hours=12,
                maximum_batch_size=30,
            )
            c_vlsi = Course(
                course_code="TEST-VLSI-UNMATCH",
                course_name="Test VLSI Unmatched Course",
                required_lab_type="VLSI Lab",
                total_training_hours=12,
                maximum_batch_size=30,
            )
            db.add_all([c_lab, c_vlsi])
            db.flush()

            b_ok = Batch(
                batch_code="TEST-APPLY-B1",
                batch_name="Apply Test Batch",
                course_id=c_lab.id,
                student_count=20,
                start_date=next_mon,
                end_date=next_fri + timedelta(days=7),
                status="Active",
            )
            b_vlsi = Batch(
                batch_code="TEST-APPLY-VLSI",
                batch_name="VLSI Unmatched Batch",
                course_id=c_vlsi.id,
                student_count=20,
                start_date=next_mon,
                end_date=next_fri,
                status="Active",
            )
            f_avail = Faculty(
                employee_code="TEST-FAC-AVAIL",
                full_name="Test Available Faculty",
                availability_status="Available",
            )
            f_leave = Faculty(
                employee_code="TEST-FAC-LEAVE",
                full_name="Test OnLeave Faculty",
                availability_status="On Leave",
            )
            db.add_all([b_ok, b_vlsi, f_avail, f_leave])
            db.commit()

            b_ok_id, b_vlsi_id = b_ok.id, b_vlsi.id
            f_avail_id, f_leave_id = f_avail.id, f_leave.id

            non_teaching = db.query(Room).filter(Room.room_type == "Lobby").first()
            non_teaching_id = non_teaching.id if non_teaching else None
        finally:
            db.close()

        client = TestClient(app)

        # 1. RBAC: unauthenticated 401 & Faculty 403
        base_preview = {
            "batch_id": b_ok_id,
            "faculty_id": f_avail_id,
            "start_date": next_mon.isoformat(),
            "end_date": next_fri.isoformat(),
            "sessions_per_week": 3,
            "hours_per_session": 2.0,
            "daily_start_time": "09:00",
            "daily_end_time": "17:00",
            "working_days": "0,1,2,3,4",
            "holidays": "",
        }
        assert client.post("/analytics/what-if/batch-expansion/preview", json=base_preview).status_code == 401
        assert client.get("/analytics/what-if/batch-expansion/history").status_code == 401

        fac_login = client.post("/auth/login", json={"identifier": fac_user, "password": faculty_password})
        assert fac_login.status_code == 200
        fac_hdr = {"Authorization": f"Bearer {fac_login.json()['access_token']}"}
        assert client.post("/analytics/what-if/batch-expansion/preview", json=base_preview, headers=fac_hdr).status_code == 403
        assert client.get("/analytics/what-if/batch-expansion/history", headers=fac_hdr).status_code == 403
        print("[PASS] 1. RBAC enforced (401 unauthenticated, 403 Faculty)")

        adm_login = client.post("/auth/login", json={"identifier": adm_user, "password": admin_password})
        assert adm_login.status_code == 200
        adm_hdr = {"Authorization": f"Bearer {adm_login.json()['access_token']}"}

        # 2. Unmatched required_lab_type ('VLSI Lab') blocked without guessing
        r_vlsi = client.post(
            "/analytics/what-if/batch-expansion/preview",
            json={**base_preview, "batch_id": b_vlsi_id},
            headers=adm_hdr,
        )
        assert r_vlsi.status_code == 400 and "without guessing" in r_vlsi.json()["detail"].lower(), r_vlsi.text
        print("[PASS] 2. Unmatched required_lab_type ('VLSI Lab') blocked with clear explanation")

        # 3. Unavailable faculty blocked
        r_leave = client.post(
            "/analytics/what-if/batch-expansion/preview",
            json={**base_preview, "faculty_id": f_leave_id},
            headers=adm_hdr,
        )
        assert r_leave.status_code == 400 and "not available" in r_leave.json()["detail"].lower(), r_leave.text
        print("[PASS] 3. Unavailable faculty blocked")

        # 4. Preview succeeds and returns faculty-checked simulation details
        r_prev = client.post("/analytics/what-if/batch-expansion/preview", json=base_preview, headers=adm_hdr)
        assert r_prev.status_code == 200, r_prev.text
        prev = r_prev.json()
        assert len(prev["proposed_classes"]) == 3
        assert prev["not_checked"] == ["equipment and software"]
        assert "Computer Lab" in prev["room_type_mapping"]["mapping_explanation"]
        print("[PASS] 4. Preview returned 3 clash-free classes with room_type mapping & not_checked notice")

        # Also check POST /analytics/what-if with batch_id + faculty_id
        r_wi = client.post(
            "/analytics/what-if",
            json={
                "scenario": "batch_expansion",
                "start_date": next_mon.isoformat(),
                "end_date": next_fri.isoformat(),
                "batch_id": b_ok_id,
                "faculty_id": f_avail_id,
                "sessions_per_week": 3,
                "hours_per_session": 2.0,
            },
            headers=adm_hdr,
        )
        assert r_wi.status_code == 200, r_wi.text
        assert r_wi.json().get("faculty_checked") is True
        assert r_wi.json().get("not_checked") == ["equipment and software"]
        print("[PASS] 5. POST /analytics/what-if checks faculty availability when batch_id+faculty_id supplied")

        # 5. Apply negative validation tests (all must save 0 rows)
        items_3 = [
            {
                "schedule_date": row["schedule_date"],
                "start_time": row["start_time"],
                "end_time": row["end_time"],
                "room_id": row["room_id"],
            }
            for row in prev["proposed_classes"]
        ]

        def assert_zero_rows():
            d = SessionLocal()
            try:
                assert d.query(Schedule).filter(Schedule.batch_id == b_ok_id).count() == 0
                assert d.query(TimetableApplyBatch).filter(TimetableApplyBatch.batch_id == b_ok_id).count() == 0
            finally:
                d.close()

        # Past date
        r_bad = client.post(
            "/analytics/what-if/batch-expansion/apply",
            json={**base_preview, "idempotency_key": str(uuid.uuid4()), "start_date": (today - timedelta(days=5)).isoformat(), "items": [{**items_3[0], "schedule_date": (today - timedelta(days=2)).isoformat()}]},
            headers=adm_hdr,
        )
        assert r_bad.status_code == 400
        # Holiday
        r_bad = client.post(
            "/analytics/what-if/batch-expansion/apply",
            json={**base_preview, "idempotency_key": str(uuid.uuid4()), "holidays": items_3[0]["schedule_date"], "items": items_3[:1]},
            headers=adm_hdr,
        )
        assert r_bad.status_code == 400 and "holiday" in r_bad.json()["detail"].lower()
        # Wrong session length (1 hr instead of 2 hrs)
        r_bad = client.post(
            "/analytics/what-if/batch-expansion/apply",
            json={**base_preview, "idempotency_key": str(uuid.uuid4()), "items": [{**items_3[0], "end_time": "10:00"}]},
            headers=adm_hdr,
        )
        assert r_bad.status_code == 400 and "session length" in r_bad.json()["detail"].lower()
        # Outside daily window
        r_bad = client.post(
            "/analytics/what-if/batch-expansion/apply",
            json={**base_preview, "idempotency_key": str(uuid.uuid4()), "daily_end_time": "17:00", "items": [{**items_3[0], "start_time": "16:00", "end_time": "18:00"}]},
            headers=adm_hdr,
        )
        assert r_bad.status_code == 400 and "daily window" in r_bad.json()["detail"].lower()
        # Over sessions_per_week
        r_bad = client.post(
            "/analytics/what-if/batch-expansion/apply",
            json={**base_preview, "idempotency_key": str(uuid.uuid4()), "sessions_per_week": 2, "items": items_3},
            headers=adm_hdr,
        )
        assert r_bad.status_code == 400 and "sessions_per_week" in r_bad.json()["detail"].lower()
        # Self-overlapping items
        r_bad = client.post(
            "/analytics/what-if/batch-expansion/apply",
            json={**base_preview, "idempotency_key": str(uuid.uuid4()), "items": [items_3[0], items_3[0]]},
            headers=adm_hdr,
        )
        assert r_bad.status_code == 409
        # Non-teaching room
        if non_teaching_id:
            r_bad = client.post(
                "/analytics/what-if/batch-expansion/apply",
                json={**base_preview, "idempotency_key": str(uuid.uuid4()), "items": [{**items_3[0], "room_id": non_teaching_id}]},
                headers=adm_hdr,
            )
            assert r_bad.status_code == 400 and "non-teaching" in r_bad.json()["detail"].lower()
        assert_zero_rows()
        print("[PASS] 6. All invalid Apply payloads rejected atomically (0 rows saved)")

        # 6. Happy path: deselect 1 row -> apply 2 rows -> verify audit + duplicate idempotency_key
        idem_key = str(uuid.uuid4())
        selected_2 = items_3[:2]
        r_app = client.post(
            "/analytics/what-if/batch-expansion/apply",
            json={**base_preview, "idempotency_key": idem_key, "items": selected_2},
            headers=adm_hdr,
        )
        assert r_app.status_code == 200, r_app.text
        app_data = r_app.json()
        assert app_data["created_schedule_count"] == 2
        assert app_data["applied_by_name"]
        apply_batch_id = app_data["apply_batch_id"]

        r_dup = client.post(
            "/analytics/what-if/batch-expansion/apply",
            json={**base_preview, "idempotency_key": idem_key, "items": selected_2},
            headers=adm_hdr,
        )
        assert r_dup.status_code == 409, r_dup.text
        print("[PASS] 7. Apply saved 2 selected rows atomically and rejected duplicate idempotency_key (409)")

        # 7. Two simultaneous concurrent applies for the EXACT SAME remaining slot (items_3[2])
        results: list[tuple[int, str]] = []
        barrier = threading.Barrier(2)

        def concurrent_apply():
            local_client = TestClient(app)
            barrier.wait()
            resp = local_client.post(
                "/analytics/what-if/batch-expansion/apply",
                json={**base_preview, "idempotency_key": str(uuid.uuid4()), "items": [items_3[2]]},
                headers=adm_hdr,
            )
            results.append((resp.status_code, resp.text))

        t1 = threading.Thread(target=concurrent_apply)
        t2 = threading.Thread(target=concurrent_apply)
        t1.start()
        t2.start()
        t1.join()
        t2.join()
        codes = sorted(r[0] for r in results)
        assert codes == [200, 409], f"Expected exactly [200, 409] under concurrent apply, got {results}"
        print("[PASS] 8. Two simultaneous concurrent applies serialized cleanly: exactly [200, 409]")

        # 8. Undo cancels ONLY future non-completed classes; skips past and completed
        d = SessionLocal()
        try:
            # Attach one past class and one completed future class to apply_batch_id
            past_sched = Schedule(
                batch_id=b_ok_id,
                room_id=items_3[0]["room_id"],
                faculty_id=f_avail_id,
                schedule_date=today - timedelta(days=2),
                start_time=time(10, 0),
                end_time=time(12, 0),
                training_hours=2.0,
                status="Scheduled",
                apply_batch_id=apply_batch_id,
            )
            comp_sched = Schedule(
                batch_id=b_ok_id,
                room_id=items_3[0]["room_id"],
                faculty_id=f_avail_id,
                schedule_date=next_fri + timedelta(days=7),
                start_time=time(10, 0),
                end_time=time(12, 0),
                training_hours=2.0,
                status="Completed",
                apply_batch_id=apply_batch_id,
            )
            d.add_all([past_sched, comp_sched])
            d.commit()
            past_id, comp_id = past_sched.id, comp_sched.id
        finally:
            d.close()

        r_undo = client.post(f"/analytics/what-if/batch-expansion/{apply_batch_id}/undo", headers=adm_hdr)
        assert r_undo.status_code == 200, r_undo.text
        u = r_undo.json()
        assert u["cancelled_count"] == 2
        assert u["skipped_count"] == 2
        assert u["skipped_past"] == 1
        assert u["skipped_completed"] == 1

        # Verify past and completed rows remain untouched
        d = SessionLocal()
        try:
            assert d.query(Schedule).filter(Schedule.id == past_id).first().status == "Scheduled"
            assert d.query(Schedule).filter(Schedule.id == comp_id).first().status == "Completed"
        finally:
            d.close()

        # Double undo rejected
        assert client.post(f"/analytics/what-if/batch-expansion/{apply_batch_id}/undo", headers=adm_hdr).status_code == 409
        print("[PASS] 9. Undo cancelled 2 future classes, skipped 1 past + 1 completed, rejected double-undo")

        print("\nALL 9 WHAT-IF BATCH EXPANSION APPLY & UNDO TESTS PASSED!")


if __name__ == "__main__":
    run_tests()
