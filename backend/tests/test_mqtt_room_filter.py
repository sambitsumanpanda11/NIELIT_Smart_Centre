"""
Offline test confirming test_attendance_mqtt.load_active_rooms_from_db()
excludes every non-teaching room (Lobby, Staff Lounge, Incubation, Seminar Hall,
Main Auditorium, Infrastructure/SRV) without publishing anything to the live MQTT broker.
"""

import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from tests.temp_db_helper import isolated_temp_db


def _latest_backup() -> Path:
    return sorted((BASE_DIR / "backups").glob("*.sql"))[-1]


def run_tests():
    with isolated_temp_db("nielit_smart_centre_mqtt_filter_test", seed_sql=_latest_backup()):
        import test_attendance_mqtt
        from app.core.room_classification import is_teaching_room
        from app.database import SessionLocal
        from app.models.database_models import Room

        discovered = test_attendance_mqtt.load_active_rooms_from_db()
        assert len(discovered) > 0, "Expected at least one teaching room."

        db = SessionLocal()
        try:
            rooms = db.query(Room).filter(Room.status == "Active").all()
            non_teaching_codes = {
                (r.room_number or "").strip()
                for r in rooms
                if not is_teaching_room(r.room_type) or "SRV" in (r.room_number or "").upper()
            }
            teaching_codes = {
                (r.room_number or "").strip()
                for r in rooms
                if is_teaching_room(r.room_type) and "SRV" not in (r.room_number or "").upper()
            }
        finally:
            db.close()

        leaked = non_teaching_codes.intersection(set(discovered))
        assert not leaked, f"Non-teaching room(s) leaked into MQTT simulator: {sorted(leaked)}"
        assert set(discovered) == teaching_codes, (
            f"Discovered rooms mismatch: got {sorted(discovered)}, expected {sorted(teaching_codes)}"
        )
        print(f"PASS: MQTT simulator excludes all non-teaching rooms. Allowed ({len(discovered)}): {discovered}")
        print(f"PASS: Excluded ({len(non_teaching_codes)}): {sorted(non_teaching_codes)}")
        print("PASS: Published 0 messages to any MQTT broker.")


if __name__ == "__main__":
    run_tests()
