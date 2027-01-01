import unittest
from datetime import datetime, timedelta
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from app.core.rbac import normalize_role, has_permission
from app.core.deps import (
    get_current_user,
    require_admin,
    require_faculty_or_admin,
    require_staff_faculty_or_admin,
    require_permission,
)
from app.models.database_models import User, UserSession


class FakeQuery:
    def __init__(self, result):
        self.result = result

    def filter(self, *args, **kwargs):
        return self

    def first(self):
        return self.result


class FakeDB:
    def __init__(self, user=None, session=None):
        self.user = user
        self.session = session

    def query(self, model):
        if model is UserSession:
            return FakeQuery(self.session)
        if model is User:
            return FakeQuery(self.user)
        raise AssertionError(f"Unexpected database model: {model}")


def make_user(role="Administrator", active=True, account_status="Approved"):
    return SimpleNamespace(
        id=101,
        role=role,
        is_active=active,
        account_status=account_status,
    )


def make_session(revoked_at=None, expires_at=None):
    return SimpleNamespace(
        token_jti="test-jti",
        user_id=101,
        revoked_at=revoked_at,
        expires_at=expires_at or datetime.utcnow() + timedelta(minutes=10),
    )


class RBACPermissionTests(unittest.TestCase):

    def test_role_normalization(self):
        self.assertEqual(normalize_role("  FACULTY "), "faculty")
        self.assertEqual(normalize_role("Administrator"), "administrator")
        self.assertEqual(normalize_role(None), "")

    def test_administrator_has_wildcard_access(self):
        self.assertTrue(has_permission("Administrator", "analytics:export"))
        self.assertTrue(has_permission("Administrator", "any:future:permission"))

    def test_faculty_permissions(self):
        self.assertTrue(has_permission("Faculty", "analytics:read"))
        self.assertTrue(has_permission("Faculty", "analytics:export"))
        self.assertTrue(has_permission("Faculty", "rooms:read"))

    def test_staff_is_read_only_for_analytics(self):
        self.assertTrue(has_permission("Staff", "analytics:read"))
        self.assertFalse(has_permission("Staff", "analytics:export"))

    def test_student_and_unknown_roles_are_denied(self):
        self.assertFalse(has_permission("Student", "analytics:read"))
        self.assertFalse(has_permission("UnknownRole", "analytics:read"))

    def test_empty_permission_is_denied(self):
        self.assertFalse(has_permission("Administrator", ""))
        self.assertFalse(has_permission(None, "analytics:read"))


class RBACDependencyTests(unittest.TestCase):

    def test_admin_dependency_allows_only_administrator(self):
        self.assertEqual(require_admin(current_user=make_user("Administrator")).role,
                         "Administrator")

        with self.assertRaises(HTTPException) as context:
            require_admin(current_user=make_user("Faculty"))

        self.assertEqual(context.exception.status_code, 403)

    def test_faculty_or_admin_dependency(self):
        require_faculty_or_admin(current_user=make_user("Administrator"))
        require_faculty_or_admin(current_user=make_user("Faculty"))

        with self.assertRaises(HTTPException) as context:
            require_faculty_or_admin(current_user=make_user("Staff"))

        self.assertEqual(context.exception.status_code, 403)

    def test_authenticated_roles_dependency(self):
        for role in ("Administrator", "Faculty", "Staff"):
            require_staff_faculty_or_admin(current_user=make_user(role))

        with self.assertRaises(HTTPException) as context:
            require_staff_faculty_or_admin(current_user=make_user("Student"))

        self.assertEqual(context.exception.status_code, 403)

    def test_analytics_export_permission(self):
        checker = require_permission("analytics:export")

        checker(current_user=make_user("Administrator"))
        checker(current_user=make_user("Faculty"))

        with self.assertRaises(HTTPException) as context:
            checker(current_user=make_user("Staff"))

        self.assertEqual(context.exception.status_code, 403)

    def test_unknown_permission_is_denied(self):
        checker = require_permission("unknown:operation")

        with self.assertRaises(HTTPException) as context:
            checker(current_user=make_user("Faculty"))

        self.assertEqual(context.exception.status_code, 403)


class CurrentUserAuthenticationTests(unittest.TestCase):

    def test_missing_credentials_returns_401(self):
        with self.assertRaises(HTTPException) as context:
            get_current_user(credentials=None, db=None)

        self.assertEqual(context.exception.status_code, 401)

    def test_student_account_is_rejected(self):
        user = make_user("Student")
        session = make_session()
        db = FakeDB(user=user, session=session)
        credentials = HTTPAuthorizationCredentials(
            scheme="Bearer",
            credentials="test-access-token",
        )

        with patch(
            "app.core.deps.decode_access_token",
            return_value={
                "type": "access",
                "sub": "101",
                "jti": "test-jti",
            },
        ):
            with self.assertRaises(HTTPException) as context:
                get_current_user(credentials=credentials, db=db)

        self.assertEqual(context.exception.status_code, 403)

    def test_inactive_account_is_rejected(self):
        user = make_user("Administrator", active=False)
        session = make_session()
        db = FakeDB(user=user, session=session)
        credentials = HTTPAuthorizationCredentials(
            scheme="Bearer",
            credentials="test-access-token",
        )

        with patch(
            "app.core.deps.decode_access_token",
            return_value={
                "type": "access",
                "sub": "101",
                "jti": "test-jti",
            },
        ):
            with self.assertRaises(HTTPException) as context:
                get_current_user(credentials=credentials, db=db)

        self.assertEqual(context.exception.status_code, 401)

    def test_unapproved_account_is_rejected(self):
        user = make_user("Faculty", account_status="Pending")
        session = make_session()
        db = FakeDB(user=user, session=session)
        credentials = HTTPAuthorizationCredentials(
            scheme="Bearer",
            credentials="test-access-token",
        )

        with patch(
            "app.core.deps.decode_access_token",
            return_value={
                "type": "access",
                "sub": "101",
                "jti": "test-jti",
            },
        ):
            with self.assertRaises(HTTPException) as context:
                get_current_user(credentials=credentials, db=db)

        self.assertEqual(context.exception.status_code, 401)

    def test_revoked_session_is_rejected(self):
        user = make_user("Administrator")
        session = make_session(revoked_at=datetime.utcnow())
        db = FakeDB(user=user, session=session)
        credentials = HTTPAuthorizationCredentials(
            scheme="Bearer",
            credentials="test-access-token",
        )

        with patch(
            "app.core.deps.decode_access_token",
            return_value={
                "type": "access",
                "sub": "101",
                "jti": "test-jti",
            },
        ):
            with self.assertRaises(HTTPException) as context:
                get_current_user(credentials=credentials, db=db)

        self.assertEqual(context.exception.status_code, 401)


    def test_expired_session_is_rejected(self):
        user = make_user("Administrator")
        session = make_session(
            expires_at=datetime.utcnow() - timedelta(minutes=1)
        )
        db = FakeDB(user=user, session=session)
        credentials = HTTPAuthorizationCredentials(
            scheme="Bearer",
            credentials="test-access-token",
        )

        with patch(
            "app.core.deps.decode_access_token",
            return_value={
                "type": "access",
                "sub": "101",
                "jti": "test-jti",
            },
        ):
            with self.assertRaises(HTTPException) as context:
                get_current_user(credentials=credentials, db=db)

        self.assertEqual(context.exception.status_code, 401)

    def test_invalid_token_is_rejected(self):
        import jwt

        credentials = HTTPAuthorizationCredentials(
            scheme="Bearer",
            credentials="invalid-token",
        )

        with patch(
            "app.core.deps.decode_access_token",
            side_effect=jwt.InvalidTokenError("Invalid token"),
        ):
            with self.assertRaises(HTTPException) as context:
                get_current_user(
                    credentials=credentials,
                    db=FakeDB(),
                )

        self.assertEqual(context.exception.status_code, 401)

    def test_refresh_token_cannot_access_protected_routes(self):
        credentials = HTTPAuthorizationCredentials(
            scheme="Bearer",
            credentials="test-refresh-token",
        )

        with patch(
            "app.core.deps.decode_access_token",
            return_value={
                "type": "refresh",
                "sub": "101",
                "jti": "test-jti",
            },
        ):
            with self.assertRaises(HTTPException) as context:
                get_current_user(
                    credentials=credentials,
                    db=FakeDB(),
                )

        self.assertEqual(context.exception.status_code, 401)


class HTTPRouteRBACTests(unittest.IsolatedAsyncioTestCase):

    async def asyncSetUp(self):
        import httpx
        from app.main import app
        from app.database import get_db
        from app.core import deps

        self.app = app
        self.httpx = httpx
        self.get_db = get_db
        self.get_current_user = deps.get_current_user

        class EmptyQuery:
            def filter(self, *args, **kwargs):
                return self

            def join(self, *args, **kwargs):
                return self

            def group_by(self, *args, **kwargs):
                return self

            def order_by(self, *args, **kwargs):
                return self

            def all(self):
                return []

        class FakeHTTPDB:
            def query(self, *args, **kwargs):
                return EmptyQuery()

        self.app.dependency_overrides[self.get_db] = lambda: FakeHTTPDB()

    async def asyncTearDown(self):
        self.app.dependency_overrides.clear()

    async def request_as(self, role, method, path):
        self.app.dependency_overrides[self.get_current_user] = (
            lambda: SimpleNamespace(
                id=101,
                role=role,
                is_active=True,
                account_status="Approved",
            )
        )

        transport = self.httpx.ASGITransport(app=self.app)

        async with self.httpx.AsyncClient(
            transport=transport,
            base_url="http://testserver",
        ) as client:
            return await client.request(method, path)

    async def test_faculty_can_export_room_utilisation_csv(self):
        response = await self.request_as(
            "Faculty",
            "GET",
            "/analytics/export/room-utilisation",
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn("text/csv", response.headers.get("content-type", ""))
        self.assertIn("Room ID", response.text)

    async def test_staff_cannot_export_room_utilisation_csv(self):
        response = await self.request_as(
            "Staff",
            "GET",
            "/analytics/export/room-utilisation",
        )

        self.assertEqual(response.status_code, 403)

    async def test_faculty_cannot_access_user_management(self):
        response = await self.request_as(
            "Faculty",
            "GET",
            "/users",
        )

        self.assertEqual(response.status_code, 403)

    async def test_staff_cannot_access_user_management(self):
        response = await self.request_as(
            "Staff",
            "GET",
            "/users",
        )

        self.assertEqual(response.status_code, 403)

    async def test_unauthenticated_user_cannot_access_rooms(self):
        self.app.dependency_overrides.pop(self.get_current_user, None)

        transport = self.httpx.ASGITransport(app=self.app)

        async with self.httpx.AsyncClient(
            transport=transport,
            base_url="http://testserver",
        ) as client:
            response = await client.get("/rooms/")

        self.assertEqual(response.status_code, 401)


if __name__ == "__main__":
    unittest.main(verbosity=2)
