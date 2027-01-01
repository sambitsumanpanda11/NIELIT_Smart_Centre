"""
Integration tests for current biometric attendance persistence.
Uses isolated_temp_db (Alembic migrations) and in-process TestClient.
All assertions preserved; email/OTP sending mocked; zero live DB writes.

Coverage:
- Unauthenticated HTTP punch rejected (401).
- Faculty HTTP punch rejected (403).
- Administrator HTTP punch persists to PostgreSQL.
- Duplicate event UUID is idempotent.
- Repeated ENTRY resolves to EXIT.
- Cross-room ENTRY automatically closes the previous room.
- MQTT-style direct processing resolves LAB-2 to room ID 4.
- Invalid UUID and punch type are rejected.
- Exact test-created database records are cleaned up.
"""

import os
import sys
import uuid
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from tests.temp_db_helper import isolated_temp_db


def _latest_backup() -> Path:
    return sorted((BASE_DIR / "backups").glob("*.sql"))[-1]


RUN_ID = uuid.uuid4().hex[:12].upper()
TEST_STUDENT_ID = f"BIO-TEST-{RUN_ID}"

EVENT_ENTRY = str(uuid.uuid4())
EVENT_ANTI_PASSBACK = str(uuid.uuid4())
EVENT_CROSS_ROOM = str(uuid.uuid4())
EVENT_MQTT = str(uuid.uuid4())

TEST_STUDENT_NAME = "Biometric Persistence Test Fixture"


def request_json(client, method, path, body=None, headers=None):
    resp = client.request(method, path, json=body, headers=headers or {})
    try:
        parsed = resp.json()
    except Exception:
        parsed = resp.text
    return resp.status_code, parsed


def run_tests():
    admin_password = os.environ.get("SEED_ADMIN_PASSWORD", "NielitAdmin@2026")
    faculty_password = os.environ.get("SEED_FACULTY_PASSWORD", "NielitFaculty@2026")

    with isolated_temp_db("nielit_smart_centre_bio_persist_test", seed_sql=_latest_backup()):
        from fastapi.testclient import TestClient
        from app.main import app
        from app.core.encryption import email_lookup_hash
        from app.core.security import hash_password
        from app.database import SessionLocal
        from app.models.database_models import AttendanceLog, Student, User
        from app.routers.biometrics import (
            process_attendance_event,
            simulated_punches,
            student_presence,
        )

        def create_test_student():
            db = SessionLocal()
            try:
                existing = (
                    db.query(Student)
                    .filter(Student.student_id == TEST_STUDENT_ID)
                    .first()
                )
                if existing is not None:
                    raise RuntimeError(
                        "Generated test student ID already exists. Aborting."
                    )

                existing_logs = (
                    db.query(AttendanceLog)
                    .filter(AttendanceLog.student_id == TEST_STUDENT_ID)
                    .count()
                )
                if existing_logs:
                    raise RuntimeError(
                        "Attendance records already exist for generated test ID. "
                        "Aborting."
                    )

                student = Student(
                    student_id=TEST_STUDENT_ID,
                    student_name=TEST_STUDENT_NAME,
                    batch_code="BIOMETRIC-TEST",
                    status="Active",
                )
                db.add(student)
                db.commit()
                print(f"Created isolated test student: {TEST_STUDENT_ID}")
            finally:
                db.close()

        def verify_database_logs(expected_count=None):
            db = SessionLocal()
            try:
                rows = (
                    db.query(AttendanceLog)
                    .filter(AttendanceLog.student_id == TEST_STUDENT_ID)
                    .order_by(
                        AttendanceLog.punch_timestamp.asc(),
                        AttendanceLog.id.asc(),
                    )
                    .all()
                )
                if expected_count is not None:
                    assert len(rows) == expected_count, (
                        f"Expected {expected_count} attendance rows, got {len(rows)}"
                    )
                return rows
            finally:
                db.close()

        def cleanup_test_rows():
            db = SessionLocal()
            try:
                db.query(AttendanceLog).filter(
                    AttendanceLog.student_id == TEST_STUDENT_ID
                ).delete(synchronize_session=False)
                db.query(Student).filter(
                    Student.student_id == TEST_STUDENT_ID
                ).delete(synchronize_session=False)
                db.commit()

                remaining_students = (
                    db.query(Student)
                    .filter(Student.student_id == TEST_STUDENT_ID)
                    .count()
                )
                remaining_logs = (
                    db.query(AttendanceLog)
                    .filter(AttendanceLog.student_id == TEST_STUDENT_ID)
                    .count()
                )
                if remaining_students or remaining_logs:
                    raise RuntimeError("Test cleanup verification failed.")
                print("[CLEANUP] Test student and attendance records removed.")
            finally:
                db.close()

        # Prepare test credentials inside isolated temp DB only.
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

        original_simulated_punches = list(simulated_punches)
        original_student_presence = dict(student_presence)

        client_anon = TestClient(app)
        client_admin = None
        client_faculty = None
        fixture_created = False

        with patch("app.services.email_service.send_transactional_email", return_value={"sent": False, "status": "Mocked"}), \
             patch("app.routers.auth.send_transactional_email", return_value={"sent": False, "status": "Mocked"}):
            try:
                create_test_student()
                fixture_created = True

                # 1. Unauthenticated request.
                payload = {
                    "student_id": TEST_STUDENT_ID,
                    "student_name": TEST_STUDENT_NAME,
                    "room_id": 3,
                    "punch_type": "ENTRY",
                    "event_id": str(uuid.uuid4()),
                }

                status, _ = request_json(
                    client_anon,
                    "POST",
                    "/biometrics/punch",
                    payload,
                )
                assert status == 401, (
                    f"Expected unauthenticated punch 401, got {status}"
                )
                print("[PASS] 1. Unauthenticated biometric punch rejected (401)")

                # 2. Administrator login.
                client_admin = TestClient(app)
                status, admin_data = request_json(
                    client_admin,
                    "POST",
                    "/auth/login",
                    {
                        "identifier": admin_identifier,
                        "password": admin_password,
                        "remember_me": False,
                    },
                )
                assert status == 200, f"Admin login failed: {status} {admin_data}"
                admin_token = admin_data["access_token"]
                admin_headers = {"Authorization": f"Bearer {admin_token}"}
                assert admin_data["user"]["role"] == "Administrator"
                print("[PASS] 2. Administrator authentication successful")

                # 3. Faculty login and RBAC.
                client_faculty = TestClient(app)
                status, faculty_data = request_json(
                    client_faculty,
                    "POST",
                    "/auth/login",
                    {
                        "identifier": faculty_identifier,
                        "password": faculty_password,
                        "remember_me": False,
                    },
                )
                assert status == 200, f"Faculty login failed: {status} {faculty_data}"
                faculty_headers = {
                    "Authorization": f"Bearer {faculty_data['access_token']}"
                }

                status, _ = request_json(
                    client_faculty,
                    "POST",
                    "/biometrics/punch",
                    payload,
                    headers=faculty_headers,
                )
                assert status == 403, f"Expected Faculty punch 403, got {status}"
                print("[PASS] 3. Faculty biometric punch blocked (403)")

                # 4. First ENTRY persists.
                base_time = datetime.now().replace(microsecond=0)
                first_payload = {
                    "student_id": TEST_STUDENT_ID,
                    "student_name": TEST_STUDENT_NAME,
                    "room_id": 3,
                    "punch_type": "ENTRY",
                    "timestamp": base_time.isoformat(),
                    "event_id": EVENT_ENTRY,
                }

                status, first_result = request_json(
                    client_admin,
                    "POST",
                    "/biometrics/punch",
                    first_payload,
                    headers=admin_headers,
                )
                assert status == 200, f"First ENTRY failed: {status} {first_result}"
                assert first_result["status"] == "success"
                assert first_result["record"]["punch_type"] == "ENTRY"
                assert first_result["record"]["room_id"] == 3

                rows = verify_database_logs(expected_count=1)
                assert rows[0].event_id == EVENT_ENTRY
                print("[PASS] 4. Administrator ENTRY persisted to PostgreSQL")

                # 5. Duplicate delivery must not create another row.
                status, duplicate_result = request_json(
                    client_admin,
                    "POST",
                    "/biometrics/punch",
                    first_payload,
                    headers=admin_headers,
                )
                assert status == 200, (
                    f"Duplicate event request failed: {status} {duplicate_result}"
                )
                assert duplicate_result["status"] == "duplicate"
                verify_database_logs(expected_count=1)
                print("[PASS] 5. Duplicate event UUID prevented a second record")

                # 6. New ENTRY in same room resolves to EXIT.
                second_payload = {
                    **first_payload,
                    "punch_type": "ENTRY",
                    "timestamp": (base_time + timedelta(minutes=2)).isoformat(),
                    "event_id": EVENT_ANTI_PASSBACK,
                }
                status, second_result = request_json(
                    client_admin,
                    "POST",
                    "/biometrics/punch",
                    second_payload,
                    headers=admin_headers,
                )
                assert status == 200, (
                    f"Anti-passback request failed: {status} {second_result}"
                )
                assert second_result["status"] == "success"
                assert second_result["record"]["punch_type"] == "EXIT"
                assert second_result["current_status"] == "OUT"

                rows = verify_database_logs(expected_count=2)
                assert rows[-1].event_id == EVENT_ANTI_PASSBACK
                assert rows[-1].punch_type == "EXIT"
                print("[PASS] 6. Repeated ENTRY automatically resolved to EXIT")

                # 7. New ENTRY in another room closes the previous room.
                third_payload = {
                    **first_payload,
                    "room_id": 3,
                    "punch_type": "ENTRY",
                    "timestamp": (base_time + timedelta(minutes=4)).isoformat(),
                    "event_id": EVENT_CROSS_ROOM,
                }
                status, third_result = request_json(
                    client_admin,
                    "POST",
                    "/biometrics/punch",
                    third_payload,
                    headers=admin_headers,
                )
                assert status == 200 and third_result["status"] == "success"

                # Enter room 4 with a different event ID.
                fourth_payload = {
                    **first_payload,
                    "room_id": 4,
                    "punch_type": "ENTRY",
                    "timestamp": (base_time + timedelta(minutes=6)).isoformat(),
                    "event_id": str(uuid.uuid4()),
                }
                status, fourth_result = request_json(
                    client_admin,
                    "POST",
                    "/biometrics/punch",
                    fourth_payload,
                    headers=admin_headers,
                )
                assert status == 200, (
                    f"Cross-room punch failed: {status} {fourth_result}"
                )

                rows = verify_database_logs(expected_count=5)
                room_three_exits = [
                    row for row in rows
                    if row.room_id == 3
                    and row.punch_type == "EXIT"
                    and row.punch_timestamp == (base_time + timedelta(minutes=6))
                ]
                assert room_three_exits, (
                    "Cross-room ENTRY did not persist the previous room's EXIT."
                )
                print("[PASS] 7. Cross-room ENTRY persisted automatic previous-room EXIT")

                # 8. Direct MQTT-style event processing with LAB-2 code.
                mqtt_event = {
                    "event_id": EVENT_MQTT,
                    "student_id": TEST_STUDENT_ID,
                    "student_name": TEST_STUDENT_NAME,
                    "room_code": "LAB-2",
                    "punch_type": "ENTRY",
                    "source": "MQTT",
                    "timestamp": (base_time + timedelta(minutes=8)).isoformat(),
                }
                mqtt_result = process_attendance_event(mqtt_event)
                assert mqtt_result["status"] == "success", mqtt_result
                assert mqtt_result["record"]["room_id"] == 4

                db = SessionLocal()
                try:
                    mqtt_row = (
                        db.query(AttendanceLog)
                        .filter(AttendanceLog.event_id == EVENT_MQTT)
                        .first()
                    )
                    assert mqtt_row is not None
                    assert mqtt_row.room_id == 4
                    assert mqtt_row.source == "MQTT"
                finally:
                    db.close()
                print("[PASS] 8. MQTT-style event resolved LAB-2 and persisted room ID 4")

                # 9. Invalid UUID is rejected without persistence.
                invalid_uuid_payload = {
                    **first_payload,
                    "event_id": "not-a-valid-uuid",
                    "timestamp": (base_time + timedelta(minutes=10)).isoformat(),
                }
                status, invalid_uuid_result = request_json(
                    client_admin,
                    "POST",
                    "/biometrics/punch",
                    invalid_uuid_payload,
                    headers=admin_headers,
                )
                assert status == 400, (
                    f"Expected invalid UUID 400, got {status} {invalid_uuid_result}"
                )

                # 10. Invalid punch type is rejected.
                invalid_type_payload = {
                    **first_payload,
                    "punch_type": "UNKNOWN",
                    "event_id": str(uuid.uuid4()),
                    "timestamp": (base_time + timedelta(minutes=11)).isoformat(),
                }
                status, invalid_type_result = request_json(
                    client_admin,
                    "POST",
                    "/biometrics/punch",
                    invalid_type_payload,
                    headers=admin_headers,
                )
                assert status == 400, (
                    f"Expected invalid punch type 400, got {status} {invalid_type_result}"
                )

                verify_database_logs(expected_count=6)
                print("[PASS] 9. Invalid UUID and punch type rejected without DB writes")

                print("\nALL BIOMETRIC PERSISTENCE TESTS PASSED.")
            finally:
                # Revoke both login sessions using their refresh cookies.
                for label, client in (
                    ("Administrator", client_admin),
                    ("Faculty", client_faculty),
                ):
                    if client is not None:
                        try:
                            logout_status, logout_result = request_json(
                                client,
                                "POST",
                                "/auth/logout",
                            )
                            if logout_status == 200:
                                print(f"[CLEANUP] {label} session revoked.")
                            else:
                                print(
                                    f"[WARNING] {label} logout returned "
                                    f"{logout_status}: {logout_result}"
                                )
                        except Exception as exc:
                            print(f"[WARNING] {label} logout failed: {exc}")

                # Restore parent-process legacy cache state.
                simulated_punches[:] = original_simulated_punches
                student_presence.clear()
                student_presence.update(original_student_presence)

                if fixture_created:
                    cleanup_test_rows()


if __name__ == "__main__":
    run_tests()
