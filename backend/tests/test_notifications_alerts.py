"""
Integration tests for Facility #4 — Topbar Notification Center & Live SMTP Alerts.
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
    with isolated_temp_db("nielit_smart_centre_notif_test", seed_sql=_latest_backup()):
        from fastapi.testclient import TestClient
        from app.main import app
        from app.database import SessionLocal
        from app.models.database_models import User
        from app.core.security import hash_password

        # Ensure temp admin login works inside isolated temp DB only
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
        created_alert_ids = ["FAC4-SYNTHETIC-READ", "FAC4-SYNTHETIC-DISMISS"]

        # 1. Unauthenticated requests rejected (401)
        st, _ = request_json(client, "GET", "/alerts/")
        assert st == 401, f"Expected 401 on /alerts/, got {st}"
        st, _ = request_json(client, "GET", "/alerts/settings")
        assert st == 401, f"Expected 401 on /alerts/settings, got {st}"
        print("[PASS] 1. Unauthenticated /alerts/ and /alerts/settings rejected (401)")

        # 2. Faculty user access & RBAC boundaries
        st, fac_login = request_json(
            client, "POST", "/auth/login",
            {"identifier": "fac-002", "password": os.getenv("SEED_FACULTY_PASSWORD", "NielitFaculty@2026")},
        )
        assert st == 200
        fac_hdr = {"Authorization": f"Bearer {fac_login['access_token']}"}

        st, fac_alerts = request_json(client, "GET", "/alerts/", headers=fac_hdr)
        assert st == 200 and "unread_count" in fac_alerts and "alerts" in fac_alerts
        assert not any(a["alert_id"] == "AUTH-PENDING-REGISTRATIONS" for a in fac_alerts["alerts"])

        st, _ = request_json(client, "GET", "/alerts/settings", headers=fac_hdr)
        assert st == 403, f"Faculty must receive 403 on /alerts/settings, got {st}"
        st, _ = request_json(client, "POST", "/alerts/dispatch", body={"dry_run": True}, headers=fac_hdr)
        assert st == 403, f"Faculty must receive 403 on /alerts/dispatch, got {st}"
        print("[PASS] 2. Faculty alert inbox allowed (200) and SMTP admin endpoints blocked (403)")

        # 3. Admin login + read/dismiss persistence + read-all
        st, adm_login = request_json(
            client, "POST", "/auth/login",
            {"identifier": adm_id, "password": os.getenv("SEED_ADMIN_PASSWORD", "NielitAdmin@2026")},
        )
        assert st == 200
        adm_hdr = {"Authorization": f"Bearer {adm_login['access_token']}"}

        st, read_res = request_json(client, "POST", f"/alerts/{created_alert_ids[0]}/read", headers=adm_hdr)
        assert st == 200 and read_res["state"] == "read"

        st, dis_res = request_json(client, "POST", f"/alerts/{created_alert_ids[1]}/dismiss", headers=adm_hdr)
        assert st == 200 and dis_res["state"] == "dismissed"

        st, all_read_res = request_json(client, "POST", "/alerts/read-all", headers=adm_hdr)
        assert st == 200 and all_read_res["status"] == "success"

        st, adm_alerts_after = request_json(client, "GET", "/alerts/", headers=adm_hdr)
        assert st == 200 and adm_alerts_after["unread_count"] == 0
        print("[PASS] 3. Per-user read, dismissal, and read-all state persisted")

        # 4. Admin NotificationPreference GET + PUT persistence
        st, settings_before = request_json(client, "GET", "/alerts/settings", headers=adm_hdr)
        assert st == 200 and "preferences" in settings_before and "smtp_status" in settings_before

        st, updated_pref = request_json(
            client, "PUT", "/alerts/settings",
            body={"recipient_email": "facility4-verify@nielit.gov.in", "min_severity": "High", "email_alerts_enabled": True},
            headers=adm_hdr,
        )
        assert st == 200 and updated_pref["preferences"]["recipient_email"] == "facility4-verify@nielit.gov.in"
        assert updated_pref["preferences"]["min_severity"] == "High"
        print("[PASS] 4. Notification preferences updated & persisted")

        # 5. Admin SMTP dispatch / preview audit logging
        st, dispatch_res = request_json(client, "POST", "/alerts/dispatch", body={"dry_run": True}, headers=adm_hdr)
        assert st == 200 and dispatch_res["dispatch"]["status"] == "Simulated"
        dispatch_id = dispatch_res["dispatch"]["id"]

        st, settings_after = request_json(client, "GET", "/alerts/settings", headers=adm_hdr)
        assert st == 200 and any(d["id"] == dispatch_id for d in settings_after["recent_dispatches"])
        print("[PASS] 5. Alert email digest preview generated & logged")

        print("\nALL 5 NOTIFICATION & ALERTS INTEGRATION TESTS PASSED!")


if __name__ == "__main__":
    run_tests()
