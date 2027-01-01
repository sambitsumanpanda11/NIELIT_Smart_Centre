"""
Integration tests for Facility #2 (Timetable & AI Conflict-Free Scheduler).
Uses isolated_temp_db (Alembic migrations) and in-process TestClient.
All assertions preserved; SMTP/email sending disabled; zero live DB writes.
"""

import os
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from tests.temp_db_helper import isolated_temp_db


def _latest_backup() -> Path:
    return sorted((BASE_DIR / "backups").glob("*.sql"))[-1]


def request_json(client, method, path, body=None, headers=None):
    resp = client.request(method, path, json=body, headers=headers or {})
    try:
        parsed = resp.json()
    except Exception:
        parsed = resp.text
    return resp.status_code, parsed


def run_tests():
    test_date = "2026-12-29"
    with isolated_temp_db("nielit_smart_centre_sched_test", seed_sql=_latest_backup()):
        from fastapi.testclient import TestClient
        from app.main import app
        from app.database import SessionLocal
        from app.models.database_models import User
        from app.core.security import hash_password

        db = SessionLocal()
        try:
            adm = db.query(User).filter(User.username == "fac-001").first() or db.query(User).filter(User.role.ilike("%admin%")).first()
            adm.password_hash = hash_password(os.getenv("SEED_ADMIN_PASSWORD", "NielitAdmin@2026"))
            adm.account_status = "Approved"
            adm.is_active = True
            adm.is_email_verified = True
            adm_id = adm.username
            db.commit()
        finally:
            db.close()

        client = TestClient(app)

        # 1. Unauthenticated /schedules/ & /analytics/conflicts rejected (401)
        st, _ = request_json(client, "GET", "/schedules/")
        assert st == 401
        st, _ = request_json(client, "GET", "/analytics/conflicts")
        assert st == 401
        print("[PASS] 1. Unauthenticated /schedules/ & /analytics/conflicts rejected (401)")

        # 2. Faculty read access + RBAC block on write/AI endpoints
        st, fac_login = request_json(
            client, "POST", "/auth/login",
            {"identifier": "fac-002", "password": os.getenv("SEED_FACULTY_PASSWORD", "NielitFaculty@2026")},
        )
        assert st == 200
        fac_hdr = {"Authorization": f"Bearer {fac_login['access_token']}"}

        st, sched_list = request_json(client, "GET", "/schedules/", headers=fac_hdr)
        assert st == 200 and len(sched_list) >= 10
        st, conf_res = request_json(client, "GET", "/analytics/conflicts", headers=fac_hdr)
        assert st == 200 and "total_conflicts" in conf_res

        st, _ = request_json(
            client, "POST", "/auto-scheduling/recommendations",
            body={"batch_id": 1, "faculty_id": 2, "schedule_date": test_date, "duration_hours": 2},
            headers=fac_hdr,
        )
        assert st == 403, f"Faculty must get 403 on /auto-scheduling/recommendations, got {st}"
        print("[PASS] 2. Faculty read allowed (200) and scheduling write/AI blocked (403)")

        # 3. Admin login + AI Auto-Schedule Recommendations
        st, adm_login = request_json(
            client, "POST", "/auth/login",
            {"identifier": adm_id, "password": os.getenv("SEED_ADMIN_PASSWORD", "NielitAdmin@2026")},
        )
        assert st == 200
        adm_hdr = {"Authorization": f"Bearer {adm_login['access_token']}"}

        st, auto_res = request_json(
            client, "POST", "/auto-scheduling/recommendations",
            body={
                "batch_id": 1,
                "faculty_id": 2,
                "schedule_date": test_date,
                "duration_hours": 2,
                "preferred_start": "09:00:00",
                "preferred_end": "17:00:00",
                "limit": 5,
            },
            headers=adm_hdr,
        )
        assert st == 200 and auto_res["recommendation_count"] >= 1
        rec = auto_res["recommendations"][0]
        print("[PASS] 3. AI Auto-Schedule returned ranked conflict-free slot recommendations")

        # 4. OR-Tools CP-SAT Multi-Session Optimization
        st, or_res = request_json(
            client, "POST", "/optimization/recommendations",
            body={
                "schedule_date": test_date,
                "preferred_start": "09:00:00",
                "preferred_end": "17:00:00",
                "slot_minutes": 30,
                "time_limit": 10,
                "sessions": [
                    {"session_name": "Python Lab", "batch_id": 1, "faculty_id": 2, "duration_hours": 2},
                    {"session_name": "Web Lab", "batch_id": 2, "faculty_id": 3, "duration_hours": 2},
                ],
            },
            headers=adm_hdr,
        )
        assert st == 200 and len(or_res.get("recommendations") or []) >= 1
        print("[PASS] 4. Google OR-Tools CP-SAT multi-session optimization succeeded")

        # 5. Schedule Create (201) -> Conflict Rejection (400) -> Update (200) -> Delete (200 -> 404)
        st, created = request_json(
            client, "POST", "/schedules/",
            body={
                "batch_id": rec["batch_id"],
                "room_id": rec["room_id"],
                "faculty_id": rec["faculty_id"],
                "schedule_date": test_date,
                "start_time": rec["start_time"],
                "end_time": rec["end_time"],
                "training_hours": 2.0,
                "status": "Scheduled",
            },
            headers=adm_hdr,
        )
        assert st in (200, 201), f"Create schedule failed: {st} {created}"
        created_schedule_id = created["schedule"]["id"]

        st, conflict_err = request_json(
            client, "POST", "/schedules/",
            body={
                "batch_id": 2,
                "room_id": rec["room_id"],
                "faculty_id": 3,
                "schedule_date": test_date,
                "start_time": rec["start_time"],
                "end_time": rec["end_time"],
                "training_hours": 2.0,
                "status": "Scheduled",
            },
            headers=adm_hdr,
        )
        assert st == 400 and "conflict" in str(conflict_err).lower(), f"Expected 400 conflict, got {st}: {conflict_err}"

        st, updated = request_json(
            client, "PUT", f"/schedules/{created_schedule_id}",
            body={"status": "Completed"},
            headers=adm_hdr,
        )
        assert st == 200 and updated["schedule"]["status"] == "Completed"

        st, _ = request_json(client, "DELETE", f"/schedules/{created_schedule_id}", headers=adm_hdr)
        assert st == 200
        st, _ = request_json(client, "GET", f"/schedules/{created_schedule_id}", headers=adm_hdr)
        assert st == 404
        print("[PASS] 5. Schedule CRUD + server-side overlap conflict guard verified")

        print("\nALL 5 TIMETABLE & AI SCHEDULER INTEGRATION TESTS PASSED!")


if __name__ == "__main__":
    run_tests()
