"""
Integration test for pre-registration Email OTP verification before form submission:
1. POST /auth/register/send-otp validates duplicate email/username and generates RegistrationEmailOTP
   without inserting a User row yet.
2. POST /auth/register/verify-otp rejects wrong OTP, validates correct 6-digit OTP, and returns verification_token.
3. POST /auth/register with valid email_otp_token creates User as Pending + is_email_verified=True
   and sends the registration confirmation email without creating a post-registration EmailOTP row.
4. Reusing the same email_otp_token is rejected (400).
"""

import http.cookiejar
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path
from unittest.mock import PropertyMock, patch

from fastapi.testclient import TestClient

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

# Always use the isolated integration-test database.
from dotenv import load_dotenv
from sqlalchemy.engine import make_url
import os

load_dotenv(BASE_DIR / ".env")

raw_database_url = os.environ.get("DATABASE_URL")
if not raw_database_url:
    raise RuntimeError("DATABASE_URL missing from backend/.env")

test_database_url = make_url(raw_database_url).set(
    database="nielit_smart_centre_encryption_test"
)
os.environ["DATABASE_URL"] = test_database_url.render_as_string(
    hide_password=False
)

from app.core.encryption import email_lookup_hash
from app.database import SessionLocal
from app.main import app
from app.models.database_models import AdminAuditLog, EmailOTP, RegistrationEmailOTP, User
from tests.temp_db_helper import abort_if_live_db


def run_tests():
    test_email = "preotp_verify_user@nielit.gov.in"
    test_username = "preotp_faculty_99"
    email_hash = email_lookup_hash(test_email)

    def cleanup():
        db = SessionLocal()
        try:
            abort_if_live_db(db)
            u = db.query(User).filter(User.email_lookup_hash == email_hash).first()
            if u:
                db.query(EmailOTP).filter(EmailOTP.user_id == u.id).delete(synchronize_session=False)
                db.query(AdminAuditLog).filter(AdminAuditLog.target_user_id == u.id).delete(synchronize_session=False)
                db.delete(u)
            db.query(RegistrationEmailOTP).filter(
                RegistrationEmailOTP.email_lookup_hash == email_hash
            ).delete(synchronize_session=False)
            db.commit()
        finally:
            db.close()

    cleanup()

    sent_emails = []

    def fake_send_email(to_email: str, subject: str, body: str):
        sent_emails.append({"to": to_email, "subject": subject, "body": body})
        return True, "Mock SMTP delivered"

    client = TestClient(app)

    try:
        with patch("app.routers.auth.send_transactional_email", side_effect=fake_send_email), \
             patch("app.core.config.Settings.smtp_configured", new_callable=PropertyMock, return_value=True):

            # 1. Duplicate email rejected before OTP
            res_dup = client.post(
                "/auth/register/send-otp",
                json={"email": "admin@nielitbbsr.in", "full_name": "Duplicate Check"},
            )
            assert res_dup.status_code == 409, f"Expected 409 for duplicate email, got {res_dup.status_code}"
            print("[PASS] 1. Duplicate email blocked before sending OTP (409)")

            # 2. Send pre-registration OTP -> no User created yet, 1 OTP email captured
            captured_otp = "482913"
            with patch("app.routers.auth.generate_email_otp", return_value=captured_otp):
                res_send = client.post(
                    "/auth/register/send-otp",
                    json={
                        "email": test_email,
                        "full_name": "Pre OTP Faculty",
                        "username": test_username,
                    },
                )
            assert res_send.status_code == 200, res_send.text
            send_data = res_send.json()
            assert send_data["sent"] is True and send_data["otp_required"] is True
            assert len(sent_emails) == 1 and captured_otp in sent_emails[0]["body"]

            db = SessionLocal()
            assert db.query(User).filter(User.email_lookup_hash == email_hash).first() is None
            db.close()
            print("[PASS] 2. Pre-registration OTP emailed without creating User row yet")

            # 3. Wrong OTP rejected (400), right OTP returns verification_token
            res_bad = client.post(
                "/auth/register/verify-otp",
                json={"email": test_email, "otp": "000000"},
            )
            assert res_bad.status_code == 400

            res_ok = client.post(
                "/auth/register/verify-otp",
                json={"email": test_email, "otp": captured_otp},
            )
            assert res_ok.status_code == 200, res_ok.text
            verify_token = res_ok.json()["verification_token"]
            assert verify_token
            print("[PASS] 3. Invalid OTP rejected (400) and valid OTP issued verification_token")

            # 4a. Wrong/tampered verification_token rejected (400) before user creation
            reg_payload = {
                "full_name": "Pre OTP Faculty",
                "email": test_email,
                "mobile_number": "9876543210",
                "gender": "Male",
                "employee_or_student_id": "EMP-PRE-OTP-99",
                "username": test_username,
                "password": "StrongPass@2026",
                "confirm_password": "StrongPass@2026",
                "role": "Faculty",
                "department": "Computer Science & AI",
                "designation_or_course": "Assistant Professor",
                "email_otp_token": "tampered_invalid_token_1234567890",
            }
            res_bad_tok = client.post("/auth/register", json=reg_payload)
            assert res_bad_tok.status_code == 400

            # 4b. Submit /auth/register with valid verification_token -> Pending User + is_email_verified=True + request mail (no OTP)
            reg_payload["email_otp_token"] = verify_token
            res_reg = client.post("/auth/register", json=reg_payload)
            assert res_reg.status_code == 201, res_reg.text
            reg_data = res_reg.json()
            assert reg_data["account_status"] == "Pending"
            assert reg_data["email_verification_sent"] is True
            assert len(sent_emails) == 2
            assert "Registration Request Received" in sent_emails[1]["subject"]
            assert captured_otp not in sent_emails[1]["body"]

            db = SessionLocal()
            created = db.query(User).filter(User.email_lookup_hash == email_hash).first()
            assert created is not None and created.is_email_verified is True
            assert db.query(EmailOTP).filter(EmailOTP.user_id == created.id).first() is None
            db.close()
            print("[PASS] 4. Verified OTP submitted Pending registration with is_email_verified=True and confirmation mail")

            # 5. Replay same registration request / token rejected
            res_replay = client.post(
                "/auth/register",
                json={**reg_payload, "username": f"{test_username}_2"},
            )
            assert res_replay.status_code in (400, 409)
            db = SessionLocal()
            rec = db.query(RegistrationEmailOTP).filter(
                RegistrationEmailOTP.email_lookup_hash == email_hash
            ).first()
            assert rec is not None and rec.used_at is not None
            db.close()
            print("[PASS] 5. RegistrationEmailOTP marked used and replay blocked")

        print("\nALL 5 PRE-REGISTRATION OTP TESTS PASSED!")
    finally:
        cleanup()


if __name__ == "__main__":
    run_tests()
