import argparse
import json
import logging
import os
import sys
import time
import uuid
from datetime import datetime
from pathlib import Path

import paho.mqtt.client as mqtt
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[1]
ENV_FILE = BACKEND_DIR / ".env"

sys.path.insert(0, str(BACKEND_DIR))
load_dotenv(dotenv_path=ENV_FILE, override=False)

from sqlalchemy import func

from app.database import SessionLocal
from app.models.database_models import AttendanceLog, Room, Student


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(message)s",
)

logger = logging.getLogger("nielit.attendance.simulator")

ALLOWED_ROOM_TYPES = ("classroom", "computer lab", "lab")
MAX_STUDENTS_PER_RUN = 20


def discover_simulation_data():
    """Discover eligible rooms and safe registered SIM students from PostgreSQL."""

    db = SessionLocal()

    try:
        rooms = (
            db.query(
                Room.id,
                Room.room_number,
                Room.room_name,
                Room.room_type,
            )
            .filter(
                func.lower(Room.status) == "active",
                func.lower(Room.room_type).in_(ALLOWED_ROOM_TYPES),
            )
            .order_by(Room.id)
            .all()
        )

        students = (
            db.query(Student.student_id)
            .filter(
                Student.student_id.ilike("SIM-%"),
                func.lower(Student.status) == "active",
            )
            .order_by(Student.student_id)
            .all()
        )

        student_ids = [row[0] for row in students]

        today_start = datetime.now().replace(
            hour=0,
            minute=0,
            second=0,
            microsecond=0,
        )

        logs = (
            db.query(
                AttendanceLog.student_id,
                AttendanceLog.room_id,
                AttendanceLog.punch_type,
                AttendanceLog.id,
                AttendanceLog.punch_timestamp,
            )
            .filter(
                AttendanceLog.student_id.in_(student_ids),
                AttendanceLog.punch_timestamp >= today_start,
            )
            .order_by(
                AttendanceLog.punch_timestamp.asc(),
                AttendanceLog.id.asc(),
            )
            .all()
        ) if student_ids else []

        room_states = {}

        for log in logs:
            room_states[(log.student_id, log.room_id)] = (
                "IN"
                if str(log.punch_type).upper() == "ENTRY"
                else "OUT"
            )

        students_currently_inside = {
            student_id
            for (student_id, room_id), state in room_states.items()
            if state == "IN"
        }

        safe_students = [
            student_id
            for student_id in student_ids
            if student_id not in students_currently_inside
        ]

        return rooms, safe_students

    finally:
        db.close()


def create_publisher():
    broker = os.getenv("MQTT_BROKER")
    port = int(os.getenv("MQTT_PORT", "1883"))
    username = os.getenv("MQTT_USERNAME")
    password = os.getenv("MQTT_PASSWORD")
    topic = os.getenv(
        "MQTT_ATTENDANCE_TOPIC",
        "nielit/smartcentre/attendance",
    )

    if not broker:
        raise RuntimeError("MQTT_BROKER is not configured in backend .env")

    client = mqtt.Client(
        mqtt.CallbackAPIVersion.VERSION2,
        client_id=f"nielit_attendance_simulator_{uuid.uuid4().hex[:8]}",
        protocol=mqtt.MQTTv311,
    )

    if username:
        client.username_pw_set(username, password)

    return client, broker, port, topic


def publish_event(client, topic, student_id, room_id, punch_type):
    event = {
        "student_id": student_id,
        "room_id": int(room_id),
        "punch_type": punch_type,
        "timestamp": datetime.now().isoformat(timespec="seconds"),
        "event_id": str(uuid.uuid4()),
        "source": "SIMULATOR",
    }

    payload = json.dumps(event)

    info = client.publish(
        topic,
        payload=payload,
        qos=1,
        retain=False,
    )

    info.wait_for_publish(timeout=10)

    if not info.is_published():
        raise RuntimeError(
            f"MQTT publish was not acknowledged for "
            f"{student_id} {punch_type}"
        )

    logger.info(
        "Published | student=%s | room_id=%s | punch=%s | event_id=%s",
        student_id,
        room_id,
        punch_type,
        event["event_id"],
    )


def main():
    parser = argparse.ArgumentParser(
        description="Dynamic NIELIT Smart Centre MQTT attendance simulator."
    )

    parser.add_argument(
        "--count",
        type=int,
        default=6,
        help="Number of registered SIM students to simulate (default: 6).",
    )

    parser.add_argument(
        "--interval",
        type=float,
        default=1.5,
        help="Delay between published events in seconds (default: 1.5).",
    )

    parser.add_argument(
        "--publish",
        action="store_true",
        help="Actually publish MQTT events. Without this, only dry-run is performed.",
    )

    args = parser.parse_args()

    if not 1 <= args.count <= MAX_STUDENTS_PER_RUN:
        parser.error(
            f"--count must be between 1 and {MAX_STUDENTS_PER_RUN}."
        )

    if not 0.5 <= args.interval <= 10:
        parser.error("--interval must be between 0.5 and 10 seconds.")

    rooms, safe_students = discover_simulation_data()

    print("\n========== DYNAMIC MQTT SIMULATOR ==========")
    print("Environment file:", ENV_FILE)
    print("Mode:", "LIVE PUBLISH" if args.publish else "DRY RUN")
    print("Eligible active rooms:", len(rooms))
    print("Safe registered SIM students:", len(safe_students))

    if not rooms:
        raise SystemExit("No eligible active attendance rooms found.")

    if not safe_students:
        raise SystemExit("No safe registered SIM students are available.")

    if args.count > len(safe_students):
        raise SystemExit(
            f"Requested {args.count} students, but only "
            f"{len(safe_students)} are currently safe."
        )

    selected_students = safe_students[:args.count]

    print("\n========== DATABASE-DISCOVERED ROOMS ==========")

    for room in rooms:
        print(
            f"ID={room.id} | Number={room.room_number} | "
            f"Name={room.room_name} | Type={room.room_type}"
        )

    print("\n========== SIMULATION PLAN ==========")

    assignments = []

    for index, student_id in enumerate(selected_students):
        room = rooms[index % len(rooms)]
        assignments.append((student_id, room))

        print(
            f"{student_id} -> {room.room_name} "
            f"(room_id={room.id}) -> ENTRY -> EXIT"
        )

    print("\nStudents selected:", len(assignments))
    print("Events per student: 2")
    print("Total planned events:", len(assignments) * 2)

    if not args.publish:
        print("\nDRY RUN COMPLETE.")
        print("No MQTT messages were published.")
        print("No attendance or PC occupancy records were changed.")
        print("Review this plan before using --publish.")
        return

    print("\nWARNING: LIVE PUBLISH WILL WRITE ATTENDANCE EVENTS.")
    print("PC allocation/release may also occur through the subscriber.")
    print("The publisher will now connect to the configured broker.")

    client, broker, port, topic = create_publisher()

    print("Broker:", broker)
    print("Port:", port)
    print("Topic:", topic)

    try:
        client.connect(broker, port, keepalive=60)
        client.loop_start()

        for student_id, room in assignments:
            publish_event(
                client,
                topic,
                student_id,
                room.id,
                "ENTRY",
            )
            time.sleep(args.interval)

            publish_event(
                client,
                topic,
                student_id,
                room.id,
                "EXIT",
            )
            time.sleep(args.interval)

        # Allow the subscriber time to receive the final messages.
        time.sleep(2)

        print("\nMQTT publishing sequence completed.")
        print(
            "Check subscriber logs and PostgreSQL attendance records "
            "to verify processing."
        )

    finally:
        client.loop_stop()
        client.disconnect()


if __name__ == "__main__":
    main()
