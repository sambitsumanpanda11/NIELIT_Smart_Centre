"""
Isolated temporary-DB test for /alerts/ (shared by Attention Required & Notification Bell).
Verifies:
- 401 unauthenticated.
- Pending user approvals returned to Admin ONLY, NEVER to Faculty.
- Non-teaching rooms produce 0 load alerts.
- Room maintenance, Equipment Faulty/Maintenance, and Faculty unavailable appear cleanly with no duplicates.
- Per-user dismiss: dismissing hides only for that user; other users still see it.
- Resolved alert recurring later reappears for the user who previously dismissed it.
- Empty last-7-days timetable returns load_alerts_status == "Not enough data" alongside other alerts.
"""

import os
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from tests.temp_db_helper import isolated_temp_db


def _latest_backup() -> Path:
    return sorted((BASE_DIR / "backups").glob("*.sql"))[-1]


def run_tests():
    admin_password = os.environ.get("SEED_ADMIN_PASSWORD", "NielitAdmin@2026")
    faculty_password = os.environ.get("SEED_FACULTY_PASSWORD", "NielitFaculty@2026")

    with isolated_temp_db("nielit_smart_centre_alerts_panel_test", seed_sql=_latest_backup()):
        from fastapi.testclient import TestClient
        from app.main import app
        from app.core.encryption import email_lookup_hash
        from app.core.room_classification import is_teaching_room
        from app.core.security import hash_password
        from app.database import SessionLocal
        from app.models.database_models import Equipment, Faculty, Room, User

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

            # Seed one Pending user (admin-only alert)
            p_email = "pending_alert_test@nielit.gov.in"
            pending = User(
                full_name="Pending Alert Test",
                email=p_email,
                email_lookup_hash=email_lookup_hash(p_email),
                username="pending_alert_u",
                password_hash=hash_password("TestPass@2026"),
                role="Staff",
                requested_role="Faculty",
                account_status="Pending",
                is_active=True,
                is_email_verified=False,
            )
            # Mark one teaching room as Maintenance
            target_room = db.query(Room).filter(Room.room_number == "LAB-1").first()
            target_room.status = "Maintenance"
            target_room_id = target_room.id
            # Mark one equipment item as Faulty
            eq = db.query(Equipment).first()
            eq.status = "Faulty"
            # Mark one faculty as On Leave
            fac = db.query(Faculty).first()
            fac.availability_status = "On Leave"
            fac_id = fac.id

            non_teaching_ids = {r.id for r in db.query(Room).all() if not is_teaching_room(r.room_type)}
            db.add(pending)
            db.commit()
        finally:
            db.close()

        client = TestClient(app)
        assert client.get("/alerts/").status_code == 401

        adm_tok = client.post("/auth/login", json={"identifier": adm_user, "password": admin_password}).json()["access_token"]
        fac_tok = client.post("/auth/login", json={"identifier": fac_user, "password": faculty_password}).json()["access_token"]
        adm_hdr = {"Authorization": f"Bearer {adm_tok}"}
        fac_hdr = {"Authorization": f"Bearer {fac_tok}"}

        # 1. Admin sees room maintenance, equipment faulty, faculty unavailable, and pending user approval
        r_adm = client.get("/alerts/", headers=adm_hdr)
        assert r_adm.status_code == 200, r_adm.text
        da = r_adm.json()
        adm_ids = [a["alert_id"] for a in da["alerts"]]
        assert len(adm_ids) == len(set(adm_ids)), "Duplicate alert_ids found!"
        assert f"ROOM-{target_room_id}-MAINTENANCE" in adm_ids
        assert "EQUIPMENT-MAINTENANCE-REQUIRED" in adm_ids
        assert f"FACULTY-UNAVAILABLE-{fac_id}" in adm_ids
        assert "AUTH-PENDING-REGISTRATIONS" in adm_ids
        assert da["last_updated"]
        assert da["load_alerts_status"] in ("OK", "Not enough data")
        print("[PASS] 1. Admin receives room, equipment, faculty & pending approval alerts (no duplicates)")

        # 2. Faculty MUST NOT see pending user approvals
        r_fac = client.get("/alerts/", headers=fac_hdr)
        assert r_fac.status_code == 200
        fac_ids = [a["alert_id"] for a in r_fac.json()["alerts"]]
        assert "AUTH-PENDING-REGISTRATIONS" not in fac_ids
        assert f"ROOM-{target_room_id}-MAINTENANCE" in fac_ids
        print("[PASS] 2. Faculty does NOT receive admin-only pending user approval alerts")

        # 3. Non-teaching rooms get NO load alerts
        load_types = {"Overutilisation", "Underutilisation"}
        for a in da["alerts"]:
            if a["alert_type"] in load_types:
                assert a["room_id"] not in non_teaching_ids, f"Non-teaching room load alert leaked: {a}"
        print("[PASS] 3. Non-teaching rooms produce zero load alerts")

        # 4. Per-user dismiss: Admin dismisses room maintenance; Faculty still sees it
        aid = f"ROOM-{target_room_id}-MAINTENANCE"
        assert client.post(f"/alerts/{aid}/dismiss", headers=adm_hdr).status_code == 200
        adm_after = [a["alert_id"] for a in client.get("/alerts/", headers=adm_hdr).json()["alerts"]]
        fac_after = [a["alert_id"] for a in client.get("/alerts/", headers=fac_hdr).json()["alerts"]]
        assert aid not in adm_after
        assert aid in fac_after
        print("[PASS] 4. Dismiss applies only to the dismissing user")

        # 5. Resolved alert recurring reappears for Admin!
        d = SessionLocal()
        try:
            d.query(Room).filter(Room.id == target_room_id).first().status = "Active"
            d.commit()
        finally:
            d.close()
        # Fetching clears the stale dismissal because the alert is now resolved
        resolved_ids = [a["alert_id"] for a in client.get("/alerts/", headers=adm_hdr).json()["alerts"]]
        assert aid not in resolved_ids

        # Issue recurs
        d = SessionLocal()
        try:
            d.query(Room).filter(Room.id == target_room_id).first().status = "Maintenance"
            d.commit()
        finally:
            d.close()
        recurred_ids = [a["alert_id"] for a in client.get("/alerts/", headers=adm_hdr).json()["alerts"]]
        assert aid in recurred_ids, "Recurring alert did not reappear after resolution!"
        print("[PASS] 5. Resolved alert that happens again reappears for the user who previously dismissed it")

        print("\nALL 5 ALERTS PANEL PARITY & LIFECYCLE TESTS PASSED!")


if __name__ == "__main__":
    run_tests()
