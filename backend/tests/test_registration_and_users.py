"""
Comprehensive functional & security test suite for:
- New User Registration (/auth/register)
- Pending/Approved/Rejected/Suspended login guards
- Admin User Management (/users, /users/{id}, approve, reject, suspend, activate)
- Audit logs & RBAC enforcement
Uses isolated_temp_db (Alembic migrations) and in-process TestClient.
All assertions preserved; email/OTP sending mocked; zero live DB writes.
"""

import os
import sys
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
    return resp.status_code, parsed


def run_tests():
    test_email = "pytest_reg_user@nielit.gov.in"
    test_username = "pytest_reg_01"

    with isolated_temp_db("nielit_smart_centre_reg_users_test", seed_sql=_latest_backup()):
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

        with patch("app.services.email_service.send_transactional_email", return_value={"sent": False, "status": "Mocked"}):
            base_payload = {
                "full_name": "Priya Ranjan Mohanty",
                "email": test_email,
                "mobile_number": "+91 9876543210",
                "gender": "Female",
                "employee_or_student_id": "EMP-REG-99",
                "username": test_username,
                "password": "StrongPass@2026",
                "confirm_password": "StrongPass@2026",
                "role": "Faculty",
                "department": "Computer Science & AI",
                "designation_or_course": "Project Engineer",
            }

            # 0a. Missing mandatory gender & mandatory employee_or_student_id
            st, _ = request_json(client, "POST", "/auth/register", {**base_payload, "gender": ""})
            assert st == 422, f"Expected 422 for missing gender, got {st}"
            st, _ = request_json(client, "POST", "/auth/register", {**base_payload, "employee_or_student_id": ""})
            assert st == 422, f"Expected 422 for missing employee ID, got {st}"
            st, _ = request_json(client, "POST", "/auth/register", {**base_payload, "role": "Student"})
            assert st == 422, f"Expected 422 for Student role, got {st}"
            print("[PASS] 0. Mandatory Gender, Employee ID, and Staff/Faculty-only role enforced (422)")

            # 1. Invalid mobile number
            st, _ = request_json(client, "POST", "/auth/register", {**base_payload, "mobile_number": "12345"})
            assert st == 422
            print("[PASS] 1. Invalid mobile number rejected (422)")

            # 2. Weak password
            st, _ = request_json(client, "POST", "/auth/register", {**base_payload, "password": "password", "confirm_password": "password"})
            assert st == 422
            print("[PASS] 2. Weak password rejected (422)")

            # 3. Password mismatch
            st, _ = request_json(client, "POST", "/auth/register", {**base_payload, "confirm_password": "DifferentPass@2026"})
            assert st == 422
            print("[PASS] 3. Password mismatch rejected (422)")

            # 4. Unauthorized Administrator registration attempt
            st, body = request_json(client, "POST", "/auth/register", {**base_payload, "role": "Administrator"})
            assert st == 403, f"Expected 403 for public Administrator registration, got {st} {body}"
            print("[PASS] 4. Public Administrator registration blocked (403)")

            # 5. Successful registration -> defaults to Staff role & Pending status
            st, reg_data = request_json(client, "POST", "/auth/register", base_payload)
            assert st == 201, f"Expected 201 for valid registration, got {st} {reg_data}"
            assert reg_data["account_status"] == "Pending"
            assert reg_data["user"]["role"] == "Staff"
            assert reg_data["user"]["requested_role"] == "Faculty"
            created_user_id = reg_data["user"]["id"]
            print("[PASS] 5. Successful registration persisted as Pending (base role Staff)")

            # 6. Verify password hash is Argon2id
            db = SessionLocal()
            db_user = db.query(User).filter(User.id == created_user_id).first()
            assert db_user is not None
            assert db_user.password_hash.startswith("$argon2id$")
            assert db_user.password_hash != "StrongPass@2026"
            db.close()
            print("[PASS] 6. Password hashed with Argon2id (never plain-text)")

            # 7. Duplicate email
            st, _ = request_json(client, "POST", "/auth/register", {**base_payload, "username": "other_user_99"})
            assert st == 409
            print("[PASS] 7. Duplicate email prevented (409)")

            # 8. Duplicate username
            st, _ = request_json(client, "POST", "/auth/register", {**base_payload, "email": "other_unique@nielit.gov.in"})
            assert st == 409
            print("[PASS] 8. Duplicate username prevented (409)")

            # 9. Pending user cannot log in
            st, body = request_json(client, "POST", "/auth/login", {"identifier": test_email, "password": "StrongPass@2026"})
            assert st == 403 and "pending" in body.get("detail", "").lower()
            print("[PASS] 9. Pending account blocked from login (403)")

            # 10. API authorization: unauthenticated & Faculty blocked from /users
            st, _ = request_json(client, "GET", "/users")
            assert st == 401
            st, fac_login = request_json(client, "POST", "/auth/login", {"identifier": "fac-002", "password": os.getenv("SEED_FACULTY_PASSWORD", "NielitFaculty@2026")})
            assert st == 200
            st, _ = request_json(client, "GET", "/users", headers={"Authorization": f"Bearer {fac_login['access_token']}"})
            assert st == 403
            print("[PASS] 10. /users endpoints protected against unauthenticated (401) & Faculty (403)")

            # 11. Administrator login, list, filter, alert notification, approve
            st, adm_login = request_json(client, "POST", "/auth/login", {"identifier": adm_id, "password": os.getenv("SEED_ADMIN_PASSWORD", "NielitAdmin@2026")})
            assert st == 200
            adm_hdr = {"Authorization": f"Bearer {adm_login['access_token']}"}

            st, alerts_data = request_json(client, "GET", "/alerts/", headers=adm_hdr)
            assert st == 200 and any(a.get("alert_id") == "AUTH-PENDING-REGISTRATIONS" for a in alerts_data.get("alerts", []))

            st, users_res = request_json(client, "GET", f"/users?q={test_username}&account_status=Pending", headers=adm_hdr)
            assert st == 200 and users_res["total"] == 1 and users_res["stats"]["pending_approvals"] >= 1

            st, approved_user = request_json(client, "POST", f"/users/{created_user_id}/approve", body={"assigned_role": "Faculty", "status_reason": "Verified NIELIT credentials"}, headers=adm_hdr)
            assert st == 200 and approved_user["account_status"] == "Approved" and approved_user["role"] == "Faculty"
            print("[PASS] 11. Admin pending notification, search/filter, and approval workflow verified")

            # 12. Approved user can log in and use token
            st, new_login = request_json(client, "POST", "/auth/login", {"identifier": test_username, "password": "StrongPass@2026"})
            assert st == 200 and new_login["user"]["role"] == "Faculty"
            new_hdr = {"Authorization": f"Bearer {new_login['access_token']}"}
            st, _ = request_json(client, "GET", "/auth/me", headers=new_hdr)
            assert st == 200
            print("[PASS] 12. Approved user successfully authenticated with promoted Faculty role")

            # 13. Suspend blocks existing session AND login; Reject blocks login
            st, _ = request_json(client, "POST", f"/users/{created_user_id}/suspend", body={"status_reason": "Policy review"}, headers=adm_hdr)
            assert st == 200
            st, _ = request_json(client, "GET", "/auth/me", headers=new_hdr)
            assert st == 401
            st, _ = request_json(client, "POST", "/auth/login", {"identifier": test_username, "password": "StrongPass@2026"})
            assert st == 403
            st, _ = request_json(client, "POST", f"/users/{created_user_id}/reject", body={"status_reason": "Incomplete document verification"}, headers=adm_hdr)
            assert st == 200
            st, _ = request_json(client, "POST", "/auth/login", {"identifier": test_username, "password": "StrongPass@2026"})
            assert st == 403
            print("[PASS] 13. Suspended & Rejected accounts blocked from login and active sessions revoked")

            # 14. Edit user and verify audit logs
            st, edited = request_json(client, "PUT", f"/users/{created_user_id}", body={"department": "VLSI & Embedded Systems", "account_status": "Approved"}, headers=adm_hdr)
            assert st == 200 and edited["department"] == "VLSI & Embedded Systems"
            st, _ = request_json(client, "GET", f"/users/{created_user_id}", headers=adm_hdr)
            assert st == 200
            st, logs = request_json(client, "GET", f"/users/audit-logs?user_id={created_user_id}", headers=adm_hdr)
            assert st == 200 and len(logs) >= 4
            actions = {entry["action"] for entry in logs}
            assert {"NEW_REGISTRATION", "APPROVE_USER", "SUSPEND_USER", "REJECT_USER", "UPDATE_USER"}.issubset(actions)
            print("[PASS] 14. Admin edit, user detail, and audit log verification completed")

            print("\nALL 14 BACKEND REGISTRATION & USER MANAGEMENT TESTS PASSED!")


if __name__ == "__main__":
    run_tests()
