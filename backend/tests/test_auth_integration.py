"""
Comprehensive functional & security test suite for NIELIT Smart Centre authentication.
Uses isolated_temp_db (Alembic migrations) and in-process TestClient.
All assertions preserved; email/OTP sending mocked; zero live DB writes.
"""

import os
import sys
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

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
    return resp.status_code, parsed, resp.headers


def run_tests():
    admin_password = os.environ.get("SEED_ADMIN_PASSWORD", "NielitAdmin@2026")
    faculty_password = os.environ.get("SEED_FACULTY_PASSWORD", "NielitFaculty@2026")

    with isolated_temp_db("nielit_smart_centre_auth_int_test", seed_sql=_latest_backup()):
        from fastapi.testclient import TestClient
        from app.main import app
        from app.core.config import settings
        from app.core.security import create_access_token, hash_password
        from app.core.encryption import email_lookup_hash
        from app.database import SessionLocal
        from app.models.database_models import User

        # Prepare test passwords inside the isolated temp DB only.
        db = SessionLocal()
        try:
            admin = db.query(User).filter(
                User.email_lookup_hash == email_lookup_hash("admin@nielitbbsr.in")
            ).first()
            if admin is None:
                admin = db.query(User).filter(User.username == "fac-001").first()
            if admin is None:
                admin = db.query(User).filter(User.role.ilike("%admin%")).first()
            admin_identifier = "admin@nielitbbsr.in"
            if admin:
                admin.password_hash = hash_password(admin_password)
                admin.account_status = "Approved"
                admin.is_active = True
                admin.is_email_verified = True
                admin.failed_login_attempts = 0
                admin.locked_until = None
                admin_identifier = admin.username

            faculty = db.query(User).filter(User.username == "fac-002").first()
            if faculty is None:
                faculty = db.query(User).filter(User.role == "Faculty").first()
            faculty_identifier = "fac-002"
            if faculty:
                faculty.password_hash = hash_password(faculty_password)
                faculty.account_status = "Approved"
                faculty.is_active = True
                faculty.is_email_verified = True
                faculty.failed_login_attempts = 0
                faculty.locked_until = None
                faculty_identifier = faculty.username
            db.commit()
        finally:
            db.close()

        client_anon = TestClient(app)
        client_admin = TestClient(app)
        client_fac = TestClient(app)
        client_rl = TestClient(app)

        with patch("app.services.email_service.send_transactional_email", return_value={"sent": False, "status": "Mocked"}), \
             patch("app.routers.auth.send_transactional_email", return_value={"sent": False, "status": "Mocked"}):
            try:
                # 1. Protected routes reject unauthenticated access
                for protected_path in ["/rooms/", "/batches/", "/faculty/", "/auth/me"]:
                    status, body, _ = request_json(client_anon, "GET", protected_path)
                    assert status == 401, f"Expected 401 for unauthenticated {protected_path}, got {status}"

                biometric_payload = {
                    "student_id": "AUTH-TEST-UNAUTH",
                    "student_name": "Authentication Test",
                    "room_id": 1,
                    "punch_type": "ENTRY",
                }
                status, body, _ = request_json(
                    client_anon,
                    "POST",
                    "/biometrics/punch",
                    biometric_payload,
                )
                assert status == 401, (
                    f"Expected 401 for unauthenticated biometric punch, got {status}"
                )

                print("[PASS] 1. Protected endpoints reject unauthenticated requests (401)")

                # 2. Empty form / validation error
                status, _, _ = request_json(client_anon, "POST", "/auth/login", {"identifier": "", "password": ""})
                assert status == 422, f"Expected 422 on empty login payload, got {status}"
                print("[PASS] 2. Empty login payload returns validation error (422)")

                # 3. Invalid email / unknown user
                status, body, _ = request_json(
                    client_anon,
                    "POST",
                    "/auth/login",
                    {"identifier": "nonexistent@nielit.gov.in", "password": "SomePassword123"},
                )
                assert status == 401, f"Expected 401 on unknown email, got {status}"
                assert "invalid" in body.get("detail", "").lower()
                print("[PASS] 3. Invalid/unknown email returns uniform 401 error")

                # 4. Incorrect password
                status, body, _ = request_json(
                    client_anon,
                    "POST",
                    "/auth/login",
                    {"identifier": admin_identifier, "password": "WrongPassword!99"},
                )
                assert status == 401, f"Expected 401 on wrong password, got {status}"
                print("[PASS] 4. Incorrect password rejected cleanly (401)")

                # 5. Successful Administrator login + cookie + role check
                status, admin_data, _ = request_json(
                    client_admin,
                    "POST",
                    "/auth/login",
                    {
                        "identifier": admin_identifier,
                        "password": admin_password,
                        "remember_me": True,
                    },
                )
                assert status == 200, f"Admin login failed: {status} {admin_data}"
                admin_token = admin_data["access_token"]
                assert admin_data["user"]["role"] == "Administrator"
                assert "nielit_refresh_token" in client_admin.cookies, "Refresh cookie missing"
                print("[PASS] 5. Successful Administrator login issues JWT and HttpOnly refresh cookie")

                # 6. Successful Faculty login
                status, fac_data, _ = request_json(
                    client_fac,
                    "POST",
                    "/auth/login",
                    {
                        "identifier": faculty_identifier,
                        "password": faculty_password,
                        "remember_me": False,
                    },
                )
                assert status == 200, f"Faculty login failed: {status} {fac_data}"
                fac_token = fac_data["access_token"]
                assert fac_data["user"]["role"] == "Faculty"
                print("[PASS] 6. Successful Faculty login issues JWT with Faculty role")

                # 7. RBAC enforcement on protected endpoints
                status, _, _ = request_json(
                    client_fac,
                    "GET",
                    "/rooms/",
                    headers={"Authorization": f"Bearer {fac_token}"},
                )
                assert status == 200, f"Faculty should read /rooms/, got {status}"

                status, _, _ = request_json(
                    client_fac,
                    "POST",
                    "/rooms/",
                    body={"floor_id": 1, "room_number": "TEST-99", "room_type": "Lab", "capacity": 20},
                    headers={"Authorization": f"Bearer {fac_token}"},
                )
                assert status == 403, f"Faculty must receive 403 on POST /rooms/, got {status}"

                status, _, _ = request_json(
                    client_fac,
                    "DELETE",
                    "/rooms/1",
                    headers={"Authorization": f"Bearer {fac_token}"},
                )
                assert status == 403, f"Faculty must receive 403 on DELETE /rooms/1, got {status}"

                status, _, _ = request_json(
                    client_admin,
                    "GET",
                    "/auth/me",
                    headers={"Authorization": f"Bearer {admin_token}"},
                )
                assert status == 200
                print("[PASS] 7. Role-based access control verified (Faculty read allowed, write/admin blocked 403)")

                # 8. Expired JWT rejection
                expired_jwt = create_access_token(
                    subject="1",
                    role="Administrator",
                    username="admin",
                    expires_delta=timedelta(seconds=-10),
                )
                status, body, _ = request_json(
                    client_anon,
                    "GET",
                    "/auth/me",
                    headers={"Authorization": f"Bearer {expired_jwt}"},
                )
                assert status == 401, f"Expired JWT must return 401, got {status}"
                print("[PASS] 8. Expired JWT access token is rejected (401)")

                # 9. Token refresh & rotation
                status, refreshed, _ = request_json(client_admin, "POST", "/auth/refresh")
                assert status == 200, f"Refresh failed: {status} {refreshed}"
                new_admin_token = refreshed["access_token"]
                assert new_admin_token != admin_token
                print("[PASS] 9. Refresh token rotation issues fresh access token")

                # 10. Logout invalidates session & access token immediately
                status, _, _ = request_json(client_admin, "POST", "/auth/logout")
                assert status == 200

                status, _, _ = request_json(
                    client_admin,
                    "GET",
                    "/auth/me",
                    headers={"Authorization": f"Bearer {new_admin_token}"},
                )
                assert status == 401, f"Revoked access token after logout must return 401, got {status}"

                status, _, _ = request_json(client_admin, "POST", "/auth/refresh")
                assert status == 401, f"Refresh after logout must return 401, got {status}"
                print("[PASS] 10. Logout immediately revokes session and invalidates tokens")

                # 11. Config status & Forgot password SMTP check
                status, cfg, _ = request_json(client_anon, "GET", "/auth/config-status")
                assert status == 200 and cfg["email_service_configured"] == settings.smtp_configured
                if not settings.smtp_configured:
                    status, _, _ = request_json(
                        client_anon,
                        "POST",
                        "/auth/forgot-password",
                        {"email": "admin@nielitbbsr.in"},
                    )
                    assert status == 503
                else:
                    status, _, _ = request_json(
                        client_anon,
                        "POST",
                        "/auth/forgot-password",
                        {"email": "unknown_nonexistent@nielitbbsr.in"},
                    )
                    assert status == 200
                print("[PASS] 11. Auth config-status and forgot-password behavior verified")

                # 12. Login Rate Limiting (429) — tested last so rate limit doesn't block earlier tests
                hit_429 = False
                for _ in range(15):
                    st, _, _ = request_json(
                        client_rl,
                        "POST",
                        "/auth/login",
                        {"identifier": "nonexistent_rl@nielit.gov.in", "password": "BadPassword1"},
                    )
                    if st == 429:
                        hit_429 = True
                        break
                assert hit_429, "Rate limiter did not return 429 after repeated rapid attempts"
                print("[PASS] 12. Login rate limiting triggered cleanly (429 Too Many Requests)")

                print("\nALL 12 BACKEND AUTHENTICATION & SECURITY INTEGRATION TESTS PASSED!")
            finally:
                # Always restore the Administrator's failed-login state.
                db = SessionLocal()
                try:
                    admin = db.query(User).filter(
                        User.email_lookup_hash == email_lookup_hash("admin@nielitbbsr.in")
                    ).first()
                    if admin:
                        admin.failed_login_attempts = 0
                        admin.locked_until = None
                        db.commit()
                        print("Administrator failed-login state restored.")
                finally:
                    db.close()


if __name__ == "__main__":
    run_tests()
