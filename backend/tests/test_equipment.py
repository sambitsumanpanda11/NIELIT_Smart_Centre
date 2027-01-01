"""
Integration tests for the Equipment & Assets module using an isolated temporary
PostgreSQL database (built/upgraded via Alembic) and in-process FastAPI TestClient.
Zero SMTP/email sending, zero writes to the live database, all assertions preserved.
"""

import os
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from tests.temp_db_helper import isolated_temp_db


def _latest_backup() -> Path:
    backups = sorted((BASE_DIR / "backups").glob("*.sql"))
    if not backups:
        raise RuntimeError("No SQL backup found in backend/backups/")
    return backups[-1]


def request_json(client, method, path, body=None, headers=None):
    resp = client.request(method, path, json=body, headers=headers or {})
    try:
        parsed = resp.json()
    except Exception:
        parsed = resp.text
    return resp.status_code, parsed


def run_tests():
    test_code = "TEST-EQ-901"

    with isolated_temp_db("nielit_smart_centre_equipment_test", seed_sql=_latest_backup()):
        from fastapi.testclient import TestClient
        from app.main import app
        from app.database import SessionLocal
        from app.models.database_models import Equipment, User
        from app.core.security import hash_password

        def cleanup_test_equipment():
            db = SessionLocal()
            try:
                db.query(Equipment).filter(
                    Equipment.asset_code == test_code
                ).delete(synchronize_session=False)
                db.commit()
            finally:
                db.close()

        # Ensure seed test credentials work inside the isolated temp DB copy ONLY
        def ensure_temp_admin_password():
            db = SessionLocal()
            try:
                adm = db.query(User).filter(User.username == "fac-001").first()
                if adm is None:
                    adm = db.query(User).filter(User.role.ilike("%admin%")).first()
                if adm is not None:
                    adm.password_hash = hash_password(os.getenv("SEED_ADMIN_PASSWORD", "NielitAdmin@2026"))
                    adm.account_status = "Approved"
                    adm.is_active = True
                    adm.is_email_verified = True
                    db.commit()
                    return adm.username
                return "admin@nielitbbsr.in"
            finally:
                db.close()

        cleanup_test_equipment()
        admin_identifier = ensure_temp_admin_password()
        client = TestClient(app)

        try:
            # 1. Unauthenticated request rejected (401)
            st, _ = request_json(client, "GET", "/equipment/")
            assert st == 401, f"Expected 401 for unauthenticated /equipment/, got {st}"
            print("[PASS] 1. Unauthenticated /equipment/ rejected (401)")

            # 2. Faculty login -> read & filter allowed, writes blocked (403)
            st, fac_login = request_json(
                client,
                "POST",
                "/auth/login",
                {"identifier": "fac-002", "password": os.getenv("SEED_FACULTY_PASSWORD", "NielitFaculty@2026")},
            )
            assert st == 200, f"Faculty login failed: {st} {fac_login}"
            fac_hdr = {"Authorization": f"Bearer {fac_login['access_token']}"}

            st, eq_list = request_json(client, "GET", "/equipment/", headers=fac_hdr)
            assert st == 200 and len(eq_list) >= 7
            st, filtered = request_json(client, "GET", "/equipment?room_id=3&category=UPS", headers=fac_hdr)
            assert st == 200 and all(item["room_id"] == 3 and item["category"] == "UPS" for item in filtered)

            st, _ = request_json(
                client,
                "POST",
                "/equipment/",
                body={"asset_code": test_code, "equipment_name": "Oscilloscope", "category": "IoT Kit"},
                headers=fac_hdr,
            )
            assert st == 403, f"Faculty must get 403 on POST /equipment/, got {st}"
            print("[PASS] 2. Faculty read/filter allowed (200) and write blocked (403)")

            # 3. Administrator creates equipment in temp PostgreSQL
            st, adm_login = request_json(
                client,
                "POST",
                "/auth/login",
                {"identifier": admin_identifier, "password": os.getenv("SEED_ADMIN_PASSWORD", "NielitAdmin@2026")},
            )
            assert st == 200, f"Admin login failed: {st} {adm_login}"
            adm_hdr = {"Authorization": f"Bearer {adm_login['access_token']}"}

            st, created_res = request_json(
                client,
                "POST",
                "/equipment/",
                body={
                    "asset_code": test_code,
                    "equipment_name": "Rigol Digital Oscilloscope",
                    "category": "IoT Kit",
                    "brand": "Rigol",
                    "model": "DS1054Z",
                    "room_id": 5,
                    "purchase_date": "2026-11-15",
                    "status": "Active",
                },
                headers=adm_hdr,
            )
            assert st == 201, f"Expected 201 creating equipment, got {st} {created_res}"
            created_id = created_res["equipment"]["id"]
            assert created_res["equipment"]["room_number"] == "LAB-3"
            print("[PASS] 3. Administrator created equipment in temp DB (201)")

            # 4. Duplicate asset_code rejected (400)
            st, _ = request_json(
                client,
                "POST",
                "/equipment/",
                body={"asset_code": test_code, "equipment_name": "Duplicate", "category": "Computer"},
                headers=adm_hdr,
            )
            assert st == 400
            print("[PASS] 4. Duplicate asset_code rejected (400)")

            # 5. Update to Under Maintenance -> smart alert triggered
            st, updated_res = request_json(
                client,
                "PUT",
                f"/equipment/{created_id}",
                body={"status": "Under Maintenance", "room_id": 4},
                headers=adm_hdr,
            )
            assert st == 200 and updated_res["equipment"]["status"] == "Under Maintenance"
            assert updated_res["equipment"]["room_id"] == 4

            st, alerts_res = request_json(client, "GET", "/alerts/", headers=adm_hdr)
            assert st == 200
            assert any(
                a.get("alert_id") == "EQUIPMENT-MAINTENANCE-REQUIRED"
                for a in alerts_res.get("alerts", [])
            )
            print("[PASS] 5. Equipment update persisted & Under Maintenance alert triggered")

            # 6. Delete temporary equipment -> 404 on subsequent GET
            st, _ = request_json(client, "DELETE", f"/equipment/{created_id}", headers=adm_hdr)
            assert st == 200
            st, _ = request_json(client, "GET", f"/equipment/{created_id}", headers=adm_hdr)
            assert st == 404
            print("[PASS] 6. Equipment delete verified (200 -> 404)")

            print("\nALL 6 EQUIPMENT MODULE INTEGRATION TESTS PASSED!")
        finally:
            cleanup_test_equipment()


if __name__ == "__main__":
    run_tests()
