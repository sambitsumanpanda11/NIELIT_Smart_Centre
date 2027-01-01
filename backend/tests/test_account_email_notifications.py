import unittest
from datetime import datetime
from types import SimpleNamespace
from unittest.mock import patch

from starlette.requests import Request

from app.models.database_models import User
from app.schemas.auth_schema import RegisterRequest
from app.routers import auth, users


class FakeQuery:
    def __init__(self, result=None):
        self.result = result

    def filter(self, *args, **kwargs):
        return self

    def first(self):
        return self.result


class FakeDB:
    """Minimal in-memory DB substitute. Never connects to PostgreSQL."""

    def __init__(self, query_result=None):
        self.query_result = query_result
        self.added = []
        self.commit_count = 0
        self.rollback_count = 0

    def query(self, model):
        return FakeQuery(self.query_result)

    def add(self, obj):
        self.added.append(obj)

    def flush(self):
        for obj in self.added:
            if isinstance(obj, User) and obj.id is None:
                obj.id = 501

    def commit(self):
        self.commit_count += 1

    def refresh(self, obj):
        return None

    def rollback(self):
        self.rollback_count += 1


def make_request(path):
    return Request(
        {
            "type": "http",
            "method": "POST",
            "path": path,
            "headers": [],
            "query_string": b"",
            "client": ("127.0.0.1", 12345),
            "server": ("testserver", 80),
            "scheme": "http",
        }
    )


def make_user(account_status="Pending"):
    return User(
        id=501,
        username="notification_test_user",
        email="notification-test@example.com",
        full_name="Notification Test User",
        password_hash="test-argon2-hash",
        role="Student",
        requested_role="Faculty",
        account_status=account_status,
        status_reason="Awaiting Administrator review",
        is_active=(account_status == "Approved"),
        is_email_verified=True,
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow(),
    )


class AccountEmailNotificationTests(unittest.TestCase):

    def test_registration_sends_receipt_and_otp_email(self):
        db = FakeDB()

        payload = RegisterRequest(
            full_name="Notification Test User",
            email="notification-test@example.com",
            mobile_number="9876543210",
            gender="Other",
            username="notification_test_user",
            password="StrongTest#123",
            confirm_password="StrongTest#123",
            role="Faculty",
            department="Computer Science",
            designation_or_course="Faculty",
            address="Bhubaneswar",
            employee_or_student_id="TEST-501",
        )

        with (
            patch.object(
                auth.auth_rate_limiter,
                "is_allowed",
                return_value=(True, 0),
            ),
            patch.object(auth, "_get_user_by_email", return_value=None),
            patch.object(auth, "hash_password", return_value="test-hash"),
            patch.object(auth, "generate_email_otp", return_value="123456"),
            patch.object(auth, "hash_email_otp", return_value="test-otp-hash"),
            patch.object(auth, "settings", SimpleNamespace(smtp_configured=True)),
            patch.object(
                auth,
                "send_transactional_email",
                return_value=(True, "Mock email sent"),
            ) as email_mock,
        ):
            result = auth.register_user(
                payload=payload,
                request=make_request("/auth/register"),
                db=db,
            )

        self.assertEqual(result.account_status, "Pending")
        self.assertFalse(result.user.is_active)
        self.assertTrue(result.email_verification_sent)

        email_mock.assert_called_once()
        args = email_mock.call_args.args

        self.assertEqual(args[0], "notification-test@example.com")
        self.assertIn("Registration Received", args[1])
        self.assertIn("registration request has been received", args[2])
        self.assertIn("Pending Administrator approval", args[2])
        self.assertIn("123456", args[2])
        self.assertIn("does not activate your account", args[2])

        print("PASS: Registration receipt and OTP email")

    def test_registration_email_failure_keeps_account_pending(self):
        db = FakeDB()

        payload = RegisterRequest(
            full_name="Notification Test User",
            email="notification-test@example.com",
            mobile_number="9876543210",
            gender="Other",
            username="notification_test_user",
            password="StrongTest#123",
            confirm_password="StrongTest#123",
            role="Faculty",
            department="Computer Science",
            designation_or_course="Faculty",
            address="Bhubaneswar",
            employee_or_student_id="TEST-501",
        )

        with (
            patch.object(
                auth.auth_rate_limiter,
                "is_allowed",
                return_value=(True, 0),
            ),
            patch.object(auth, "_get_user_by_email", return_value=None),
            patch.object(auth, "hash_password", return_value="test-hash"),
            patch.object(auth, "generate_email_otp", return_value="123456"),
            patch.object(auth, "hash_email_otp", return_value="test-otp-hash"),
            patch.object(auth, "settings", SimpleNamespace(smtp_configured=True)),
            patch.object(
                auth,
                "send_transactional_email",
                return_value=(False, "Mock SMTP failure"),
            ),
        ):
            result = auth.register_user(
                payload=payload,
                request=make_request("/auth/register"),
                db=db,
            )

        self.assertEqual(result.account_status, "Pending")
        self.assertFalse(result.user.is_active)
        self.assertFalse(result.email_verification_sent)

        otp_records = [
            obj for obj in db.added
            if obj.__class__.__name__ == "EmailOTP"
        ]
        self.assertEqual(len(otp_records), 1)
        self.assertIsNotNone(otp_records[0].used_at)

        print("PASS: Registration remains pending after email failure")

    def test_approval_sends_email_only_once(self):
        user = make_user("Pending")
        admin = SimpleNamespace(id=99)
        db = FakeDB(query_result=user)

        with (
            patch.object(users, "_log_admin_action"),
            patch.object(
                users,
                "send_transactional_email",
                return_value=(True, "Mock email sent"),
            ) as email_mock,
        ):
            first_result = users.approve_user(
                user_id=501,
                request=make_request("/users/501/approve"),
                payload=None,
                db=db,
                current_admin=admin,
            )

            self.assertEqual(first_result.account_status, "Approved")
            self.assertTrue(first_result.is_active)

            second_result = users.approve_user(
                user_id=501,
                request=make_request("/users/501/approve"),
                payload=None,
                db=db,
                current_admin=admin,
            )

        self.assertEqual(second_result.account_status, "Approved")
        self.assertTrue(second_result.is_active)
        email_mock.assert_called_once()

        args = email_mock.call_args.args
        self.assertEqual(args[0], "notification-test@example.com")
        self.assertIn("Account Approved", args[1])
        self.assertIn("Your account is now active", args[2])

        print("PASS: Approval email sent once only")

    def test_approval_succeeds_when_email_delivery_fails(self):
        user = make_user("Pending")
        admin = SimpleNamespace(id=99)
        db = FakeDB(query_result=user)

        with (
            patch.object(users, "_log_admin_action"),
            patch.object(
                users,
                "send_transactional_email",
                return_value=(False, "Mock SMTP failure"),
            ) as email_mock,
        ):
            result = users.approve_user(
                user_id=501,
                request=make_request("/users/501/approve"),
                payload=None,
                db=db,
                current_admin=admin,
            )

        self.assertEqual(result.account_status, "Approved")
        self.assertTrue(result.is_active)
        email_mock.assert_called_once()

        print("PASS: Approval succeeds despite email failure")


if __name__ == "__main__":
    unittest.main(verbosity=2)
