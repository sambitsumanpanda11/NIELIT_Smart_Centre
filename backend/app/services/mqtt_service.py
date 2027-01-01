import json
import logging
import threading
from typing import Optional

import paho.mqtt.client as mqtt

from app.core.config import settings

logger = logging.getLogger("uvicorn.error")
logger.setLevel(logging.INFO)

MQTT_BROKER = settings.MQTT_BROKER
MQTT_PORT = settings.MQTT_PORT
MQTT_USERNAME = settings.MQTT_USERNAME
MQTT_PASSWORD = settings.MQTT_PASSWORD
ATTENDANCE_TOPIC = settings.MQTT_ATTENDANCE_TOPIC

MQTT_CLIENT_ID = "nielit_fastapi_subscriber"
MQTT_KEEPALIVE = 60
MQTT_QOS = 1
RECONNECT_MIN_DELAY = 1
RECONNECT_MAX_DELAY = 30

mqtt_client: Optional[mqtt.Client] = None
mqtt_connected = False
mqtt_lock = threading.RLock()


def on_connect(client, userdata, flags, reason_code, properties):
    global mqtt_connected
    if reason_code == 0:
        mqtt_connected = True
        logger.info("Successfully connected to RabbitMQ MQTT broker.")
        result, _mid = client.subscribe(ATTENDANCE_TOPIC, qos=MQTT_QOS)
        if result == mqtt.MQTT_ERR_SUCCESS:
            logger.info(
                "MQTT subscription requested. Topic: %s | QoS: %s",
                ATTENDANCE_TOPIC,
                MQTT_QOS,
            )
        else:
            logger.error("MQTT subscription request failed. Result: %s", result)
    else:
        mqtt_connected = False
        logger.error("MQTT connection rejected. Reason: %s", reason_code)


def on_subscribe(client, userdata, mid, reason_code_list, properties):
    logger.info(
        "RabbitMQ MQTT subscription confirmed. Message ID: %s | Result: %s",
        mid,
        reason_code_list,
    )


def on_disconnect(client, userdata, disconnect_flags, reason_code, properties):
    global mqtt_connected
    mqtt_connected = False
    logger.warning("MQTT disconnected. Reason: %s", reason_code)


def on_message(client, userdata, message):
    try:
        raw_payload = message.payload.decode("utf-8")
        payload = json.loads(raw_payload)
        if not isinstance(payload, dict):
            logger.error("Invalid MQTT attendance payload (expected JSON object).")
            return

        logger.info(
            "MQTT attendance received. Topic: %s | Event ID: %r",
            message.topic,
            payload.get("event_id"),
        )
        from app.routers.biometrics import process_attendance_event
        result = process_attendance_event(payload)
        if isinstance(result, dict) and result.get("status") == "error":
            logger.warning(
                "MQTT attendance punch rejected (dropped, no retry). Event ID: %r | Reason: %s",
                payload.get("event_id"),
                result.get("message"),
            )
            return
        logger.info(
            "MQTT attendance processing completed. Event ID: %r | Result: %s",
            payload.get("event_id"),
            result,
        )
    except json.JSONDecodeError:
        logger.error("Invalid JSON received through MQTT. Topic: %s", message.topic)
    except UnicodeDecodeError:
        logger.error("MQTT message contains invalid UTF-8 data. Topic: %s", message.topic)
    except Exception:
        logger.exception("Error processing MQTT attendance event. Topic: %s", message.topic)


def start_mqtt():
    global mqtt_client
    from app.core.demo_mode import is_demo_mode

    if is_demo_mode():
        logger.warning("MQTT subscriber explicitly disabled in DEMO_MODE.")
        return

    with mqtt_lock:
        if mqtt_client is not None:
            logger.info("MQTT subscriber is already initialized.")
            return
        if not MQTT_USERNAME or not MQTT_PASSWORD:
            logger.warning("MQTT credentials are missing. MQTT subscriber will remain disabled.")
            return

        client = None
        try:
            client = mqtt.Client(
                mqtt.CallbackAPIVersion.VERSION2,
                client_id=MQTT_CLIENT_ID,
            )
            client.username_pw_set(MQTT_USERNAME, MQTT_PASSWORD)
            client.on_connect = on_connect
            client.on_disconnect = on_disconnect
            client.on_message = on_message
            client.on_subscribe = on_subscribe
            client.reconnect_delay_set(
                min_delay=RECONNECT_MIN_DELAY,
                max_delay=RECONNECT_MAX_DELAY,
            )
            logger.info(
                "Connecting to RabbitMQ MQTT broker at %s:%s",
                MQTT_BROKER,
                MQTT_PORT,
            )
            client.connect(MQTT_BROKER, MQTT_PORT, keepalive=MQTT_KEEPALIVE)
            mqtt_client = client
            client.loop_start()
            logger.info("MQTT subscriber network loop started.")
        except Exception:
            mqtt_client = None
            if client is not None:
                try:
                    client.loop_stop()
                except Exception:
                    logger.exception("Error stopping MQTT loop after startup failure.")
            logger.exception("Unable to start MQTT subscriber.")


def stop_mqtt():
    global mqtt_client, mqtt_connected
    with mqtt_lock:
        client = mqtt_client
        if client is None:
            mqtt_connected = False
            return
        mqtt_client = None
        mqtt_connected = False
        try:
            client.disconnect()
        except Exception:
            logger.exception("Error disconnecting MQTT subscriber.")
        try:
            client.loop_stop()
        except Exception:
            logger.exception("Error stopping MQTT subscriber network loop.")
        logger.info("MQTT subscriber stopped.")


def get_mqtt_status():
    return {
        "connected": mqtt_connected,
        "broker": MQTT_BROKER,
        "port": MQTT_PORT,
        "topic": ATTENDANCE_TOPIC,
        "client_id": MQTT_CLIENT_ID,
    }
