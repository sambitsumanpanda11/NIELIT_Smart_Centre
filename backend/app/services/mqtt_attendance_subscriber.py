from pathlib import Path
import json
import logging
import os

import paho.mqtt.client as mqtt
from dotenv import load_dotenv
from sqlalchemy import func

from app.database import SessionLocal
from app.models.database_models import Room, Student
from app.routers.biometrics import process_attendance_event


ENV_FILE = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(dotenv_path=ENV_FILE, override=False)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)

logger = logging.getLogger("nielit.mqtt.attendance")


def validate_registered_event(event):
    """
    Validate the registered student and active classroom/lab
    before passing the event to the attendance processor.
    """

    if not isinstance(event, dict):
        return False, "Payload must be a JSON object."

    student_id = str(event.get("student_id", "")).strip()

    if not student_id:
        return False, "student_id is required."

    raw_room_id = event.get("room_id")

    try:
        room_id = int(raw_room_id)
    except (TypeError, ValueError):
        return False, "room_id must be a numeric database room ID."

    session = SessionLocal()

    try:
        student = (
            session.query(Student.id)
            .filter(
                Student.student_id == student_id,
                func.lower(Student.status) == "active",
            )
            .first()
        )

        if student is None:
            return False, f"Student {student_id} is not registered and active."

        room = (
            session.query(Room.id)
            .filter(
                Room.id == room_id,
                func.lower(Room.status) == "active",
                func.lower(Room.room_type).in_(
                    ["classroom", "computer lab", "lab"]
                ),
            )
            .first()
        )

        if room is None:
            return False, f"Room ID {room_id} is not an active classroom or lab."

        return True, None

    finally:
        session.close()


def on_connect(client, userdata, flags, reason_code, properties):
    if getattr(reason_code, "is_failure", False):
        logger.error("MQTT connection failed: %s", reason_code)
        return

    topic = os.getenv(
        "MQTT_ATTENDANCE_TOPIC",
        "nielit/smartcentre/attendance",
    )

    result, message_id = client.subscribe(topic, qos=1)

    if result == mqtt.MQTT_ERR_SUCCESS:
        logger.info("Connected to MQTT broker.")
        logger.info("Subscribed to %s with QoS 1.", topic)
    else:
        logger.error("Subscription failed. Result: %s", result)


def on_message(client, userdata, message):
    try:
        payload = message.payload.decode("utf-8")
        event = json.loads(payload)

        valid, error_message = validate_registered_event(event)

        if not valid:
            logger.warning("Rejected MQTT event: %s", error_message)
            return

        # Do not trust a publisher-supplied source value.
        event["source"] = "MQTT"

        result = process_attendance_event(event)

        status = result.get("status", "unknown")

        if status == "success":
            logger.info(
                "Attendance processed: student=%s room=%s punch=%s event=%s",
                event.get("student_id"),
                event.get("room_id"),
                event.get("punch_type"),
                result.get("event_id"),
            )

            for allocation in result.get("pc_allocation", []):
                logger.info("PC occupancy result: %s", allocation)

        elif status == "duplicate":
            logger.info(
                "Duplicate event ignored: %s",
                result.get("event_id"),
            )

        else:
            logger.warning("Attendance event rejected: %s", result)

    except json.JSONDecodeError:
        logger.exception("Invalid JSON received on attendance topic.")

    except UnicodeDecodeError:
        logger.exception("MQTT payload is not valid UTF-8.")

    except Exception:
        logger.exception("Error processing MQTT attendance event.")


def create_client():
    broker = os.getenv("MQTT_BROKER")
    port = int(os.getenv("MQTT_PORT", "1883"))
    username = os.getenv("MQTT_USERNAME")
    password = os.getenv("MQTT_PASSWORD")

    if not broker:
        raise RuntimeError("MQTT_BROKER is missing from the environment.")

    client = mqtt.Client(
        mqtt.CallbackAPIVersion.VERSION2,
        client_id="nielit_attendance_subscriber",
        protocol=mqtt.MQTTv311,
    )

    if username:
        client.username_pw_set(username, password)

    client.on_connect = on_connect
    client.on_message = on_message

    return client, broker, port


def main():
    client, broker, port = create_client()

    logger.info("Starting NIELIT attendance MQTT subscriber.")
    logger.info("Broker: %s:%s", broker, port)

    client.connect(broker, port, keepalive=60)
    client.loop_forever()


if __name__ == "__main__":
    main()
