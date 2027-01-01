"""
NIELIT Smart Centre - Biometric Device MQTT Attendance Simulator
================================================================
Publishes realistic student ENTRY and EXIT events to RabbitMQ over MQTT,
automatically discovering all Active rooms/labs from PostgreSQL.

Usage:
  # Set publisher credentials first:
  $env:MQTT_PUBLISHER_USERNAME = "nielit_mqtt_test_pub"
  $env:MQTT_PUBLISHER_PASSWORD = "<your-publisher-password>"

  # Continuous stream (default: 60 students, 0.5s interval, auto-discover DB rooms):
  .\\backend\\venv\\Scripts\\python.exe backend\\test_attendance_mqtt.py --stream
"""

import argparse
from datetime import datetime
import json
import os
from pathlib import Path
import random
import signal
import sys
import threading
import time
from uuid import uuid4

from dotenv import load_dotenv

ENV_PATH = Path(__file__).resolve().parent / ".env"
if ENV_PATH.exists():
    load_dotenv(dotenv_path=ENV_PATH)

try:
    import paho.mqtt.client as mqtt
except ImportError:
    print("ERROR: 'paho-mqtt' is not installed in the current Python environment.")
    sys.exit(1)

BROKER = os.getenv("MQTT_BROKER", "127.0.0.1").strip()
PORT = int(os.getenv("MQTT_PORT", "1883"))
TOPIC = os.getenv("MQTT_ATTENDANCE_TOPIC", "nielit/smartcentre/attendance").strip()
USERNAME = (os.getenv("MQTT_PUBLISHER_USERNAME") or "").strip()
PASSWORD = (os.getenv("MQTT_PUBLISHER_PASSWORD") or "").strip()

BASE_STUDENTS = [
    ("STU-101", "Aarav Sharma"),
    ("STU-102", "Priya Nayak"),
    ("STU-103", "Rohan Mohanty"),
    ("STU-104", "Ananya Mishra"),
    ("STU-105", "Debasis Jena"),
    ("STU-106", "Sneha Patra"),
    ("STU-107", "Subhashree Sahoo"),
    ("STU-108", "Manas Ranjan Panda"),
    ("STU-109", "Pooja Das"),
    ("STU-110", "Bikram Keshari Rout"),
    ("STU-111", "Sambitsuman Panda"),
]

DEFAULT_ROOMS = ["LAB-1", "LAB-2", "LAB-3", "101", "102"]
ROOM_REFRESH_SECONDS = 30.0
STATS_INTERVAL_SECONDS = 10.0


def load_active_rooms_from_db():
    """Auto-discover active classrooms and labs from PostgreSQL (excluding utility rooms)."""
    try:
        backend_dir = str(Path(__file__).resolve().parent)
        if backend_dir not in sys.path:
            sys.path.insert(0, backend_dir)
        from app.core.room_classification import is_teaching_room
        from app.database import SessionLocal
        from app.models.database_models import Room

        db = SessionLocal()
        try:
            rows = (
                db.query(Room)
                .filter(Room.status == "Active")
                .order_by(Room.id.asc())
                .all()
            )
            discovered = []
            for r in rows:
                rcode = (r.room_number or "").strip()
                if not rcode:
                    continue
                if not is_teaching_room(r.room_type) or "SRV" in rcode.upper():
                    continue
                discovered.append(rcode)
            return discovered if discovered else list(DEFAULT_ROOMS)
        finally:
            db.close()
    except Exception as exc:
        print(f"WARN: Could not load rooms from database ({exc}); using fallback defaults.")
        return list(DEFAULT_ROOMS)


def _is_simulated_student(student_id: str, student_name: str) -> bool:
    sid = (student_id or "").strip().upper()
    name = (student_name or "").strip().lower()
    if sid.startswith("SIM-") or sid.startswith("MQTT-TEST"):
        return True
    if "sim student" in name or "simulated student" in name:
        return True
    return False


def load_real_students_from_db(limit: int | None = None):
    """Load real active students from PostgreSQL, excluding simulated placeholders."""
    try:
        backend_dir = str(Path(__file__).resolve().parent)
        if backend_dir not in sys.path:
            sys.path.insert(0, backend_dir)
        from app.database import SessionLocal
        from app.models.database_models import Student

        db = SessionLocal()
        try:
            rows = (
                db.query(Student)
                .filter(Student.status == "Active")
                .order_by(Student.id.asc())
                .all()
            )
            real = []
            for s in rows:
                sid = (s.student_id or "").strip()
                sname = (s.student_name or "").strip()
                if not sid or not sname:
                    continue
                if _is_simulated_student(sid, sname):
                    continue
                real.append((sid, sname))
                if limit and len(real) >= limit:
                    break
            return real
        finally:
            db.close()
    except Exception as exc:
        print(f"WARN: Could not load real students from database ({exc}); using fallback list.")
        return []


def build_student_pool(count: int):
    real = load_real_students_from_db(limit=count if count > 0 else None)
    if real:
        return real
    # Fallback only if database is unreachable/empty; never generate fake placeholder names.
    return list(BASE_STUDENTS[:count]) if count > 0 else list(BASE_STUDENTS)


class SimulationState:
    def __init__(self, students, rooms=None, min_dwell_seconds: float = 10.0):
        self.students = list(students)
        self.rooms = list(rooms or DEFAULT_ROOMS)
        self.min_dwell_seconds = max(0.0, float(min_dwell_seconds))
        self.presence = {}
        self._student_cursor = 0
        self._room_cursor = 0

    def sync_rooms(self, next_rooms):
        cleaned = [str(r).strip() for r in next_rooms if str(r).strip()]
        if not cleaned:
            return False
        changed = cleaned != self.rooms
        self.rooms = cleaned
        self._room_cursor = self._room_cursor % len(self.rooms)
        return changed

    def room_counts(self):
        counts = {room: 0 for room in self.rooms}
        for info in self.presence.values():
            if info["room"] in counts:
                counts[info["room"]] += 1
        return counts

    def _pick_room(self):
        counts = self.room_counts()
        best_room = None
        best_count = None
        n = len(self.rooms)
        for offset in range(n):
            candidate = self.rooms[(self._room_cursor + offset) % n]
            c = counts[candidate]
            if best_count is None or c < best_count:
                best_count = c
                best_room = candidate
        self._room_cursor = (self.rooms.index(best_room) + 1) % n
        return best_room

    def next_event(self, now: float):
        total = len(self.students)
        oldest_inside = None
        for _ in range(total):
            student_id, student_name = self.students[self._student_cursor]
            self._student_cursor = (self._student_cursor + 1) % total
            if student_id not in self.presence:
                return student_id, student_name, self._pick_room(), "ENTRY"
            info = self.presence[student_id]
            if now - info["entered_at"] >= self.min_dwell_seconds:
                return student_id, student_name, info["room"], "EXIT"
            if oldest_inside is None or info["entered_at"] < oldest_inside[0]:
                oldest_inside = (info["entered_at"], student_id, student_name, info["room"])
        _, student_id, student_name, room = oldest_inside
        return student_id, student_name, room, "EXIT"

    def commit_event(self, student_id: str, room: str, punch_type: str, now: float):
        if punch_type == "ENTRY":
            self.presence[student_id] = {"room": room, "entered_at": now}
        elif punch_type == "EXIT":
            self.presence.pop(student_id, None)


def get_mqtt_client(stop_event: threading.Event | None = None):
    if not USERNAME or not PASSWORD:
        print("ERROR: MQTT publisher credentials are not configured.")
        print("Set MQTT_PUBLISHER_USERNAME and MQTT_PUBLISHER_PASSWORD (environment or backend/.env).")
        print("Note: The subscriber-only MQTT_USERNAME account is rejected by RabbitMQ on PUBLISH.")
        sys.exit(1)

    client = mqtt.Client(
        mqtt.CallbackAPIVersion.VERSION2,
        client_id=f"nielit_bio_sim_{random.randint(1000, 9999)}",
    )
    client.username_pw_set(USERNAME, PASSWORD)
    client.reconnect_delay_set(min_delay=1, max_delay=15)

    connected_event = threading.Event()
    connect_error = [None]

    def on_connect(cli, userdata, flags, reason_code, properties):
        if reason_code == 0:
            connected_event.set()
        else:
            connect_error[0] = reason_code
            connected_event.set()

    def on_disconnect(cli, userdata, disconnect_flags, reason_code, properties):
        if stop_event is None or not stop_event.is_set():
            print(f"[{datetime.now().strftime('%H:%M:%S')}] WARN: MQTT disconnected (reason={reason_code}).")

    client.on_connect = on_connect
    client.on_disconnect = on_disconnect

    try:
        client.connect(BROKER, PORT, keepalive=60)
        client.loop_start()
    except Exception as exc:
        print(f"ERROR: Could not connect to MQTT Broker at {BROKER}:{PORT}: {exc}")
        sys.exit(1)

    if not connected_event.wait(timeout=5):
        client.loop_stop()
        client.disconnect()
        print(f"ERROR: Timed out waiting for MQTT connection acknowledgment from {BROKER}:{PORT}")
        sys.exit(1)

    if connect_error[0] is not None:
        client.loop_stop()
        client.disconnect()
        print(f"ERROR: MQTT Connection rejected by broker with code: {connect_error[0]}")
        sys.exit(1)

    return client


def publish_punch(client, student_id, student_name, room_id, punch_type, event_id=None, quiet=False):
    event_id = event_id or str(uuid4())
    payload = {
        "event_id": event_id,
        "student_id": student_id,
        "student_name": student_name,
        "room_id": room_id,
        "punch_type": punch_type.upper(),
        "timestamp": datetime.now().isoformat(),
    }
    result = client.publish(TOPIC, json.dumps(payload), qos=1)
    result.wait_for_publish(timeout=10)
    if not result.is_published():
        raise RuntimeError(f"MQTT publish was not acknowledged for event {event_id}")
    if not quiet:
        print(
            f"[{datetime.now().strftime('%H:%M:%S')}] "
            f"Published: {payload['student_id']} -> {payload['punch_type']} "
            f"in Room {payload['room_id']} | Event ID: {event_id}"
        )
    return payload


def print_stats(label, elapsed, sent, entries, exits, failures, room_counts):
    rate = (sent / elapsed) if elapsed > 0 else 0.0
    summary = " | ".join(f"{r}: {c}" for r, c in room_counts.items())
    print(
        f"[{datetime.now().strftime('%H:%M:%S')}] "
        f"[STATS:{label}] {sent} acked ({entries} IN, {exits} OUT, {failures} fail) "
        f"in {elapsed:.1f}s -> {rate:.2f} events/s | Active [{summary}]"
    )


def main():
    parser = argparse.ArgumentParser(description="NIELIT Biometric Device MQTT Simulator")
    parser.add_argument("--room", default="LAB-1")
    parser.add_argument("--type", default="ENTRY", choices=["ENTRY", "EXIT"])
    parser.add_argument("--student", default=None)
    parser.add_argument("--name", default=None)
    parser.add_argument("--burst", type=int, default=0)
    parser.add_argument("--stream", action="store_true")
    parser.add_argument("--interval", type=float, default=0.5)
    parser.add_argument("--students", type=int, default=60)
    parser.add_argument("--min-dwell", type=float, default=10.0)
    parser.add_argument("--rooms", default=None)
    parser.add_argument("--max-events", type=int, default=0)
    parser.add_argument("--quiet", action="store_true")
    args = parser.parse_args()

    stop_event = threading.Event()
    signal.signal(signal.SIGINT, lambda s, f: stop_event.set())
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, lambda s, f: stop_event.set())

    auto_discover = not bool(args.rooms)
    stream_rooms = (
        [r.strip() for r in args.rooms.split(",") if r.strip()]
        if args.rooms
        else load_active_rooms_from_db()
    )

    print("===============================================================")
    print("   NIELIT SMART CENTRE - BIOMETRIC MQTT SIMULATOR")
    print("===============================================================")
    print(f"Broker   : {BROKER}:{PORT}")
    print(f"Topic    : {TOPIC}")
    if args.stream:
        stream_students = build_student_pool(args.students)
        print(f"Mode     : STREAM | Students: {len(stream_students)} real | Interval: {args.interval}s | Min Dwell: {args.min_dwell}s")
        print(f"Rooms    : {', '.join(stream_rooms)}")
    print("Connecting to MQTT Broker...")

    client = get_mqtt_client(stop_event=stop_event)
    print("SUCCESS: Connected to RabbitMQ MQTT Broker.\n")

    try:
        if args.stream:
            sim = SimulationState(stream_students, rooms=stream_rooms, min_dwell_seconds=args.min_dwell)
            total_sent = total_in = total_out = total_fail = 0
            win_sent = win_in = win_out = win_fail = 0
            stream_start = window_start = last_refresh = time.monotonic()

            while not stop_event.is_set():
                if args.max_events > 0 and total_sent >= args.max_events:
                    break
                now = time.monotonic()
                if auto_discover and (now - last_refresh) >= ROOM_REFRESH_SECONDS:
                    if sim.sync_rooms(load_active_rooms_from_db()):
                        print(f"[{datetime.now().strftime('%H:%M:%S')}] [ROOMS UPDATED] Now simulating: {', '.join(sim.rooms)}")
                    last_refresh = now

                sid, sname, room, ptype = sim.next_event(now)
                try:
                    publish_punch(client, sid, sname, room, ptype, quiet=args.quiet)
                    sim.commit_event(sid, room, ptype, now)
                    total_sent += 1; win_sent += 1
                    if ptype == "ENTRY":
                        total_in += 1; win_in += 1
                    else:
                        total_out += 1; win_out += 1
                except Exception as exc:
                    total_fail += 1; win_fail += 1
                    print(f"[{datetime.now().strftime('%H:%M:%S')}] ERROR: Publish failed: {exc}")

                now_after = time.monotonic()
                if now_after - window_start >= STATS_INTERVAL_SECONDS:
                    print_stats("10s", now_after - window_start, win_sent, win_in, win_out, win_fail, sim.room_counts())
                    window_start = now_after
                    win_sent = win_in = win_out = win_fail = 0
                if args.interval > 0:
                    stop_event.wait(timeout=args.interval)

            print_stats("FINAL", time.monotonic() - stream_start, total_sent, total_in, total_out, total_fail, sim.room_counts())
        elif args.burst > 0:
            pool = build_student_pool(max(args.burst, args.students))
            for i in range(args.burst):
                if stop_event.is_set():
                    break
                sid, sname = pool[i % len(pool)]
                publish_punch(client, sid, sname, args.room, args.type, quiet=args.quiet)
                if args.interval > 0:
                    stop_event.wait(timeout=args.interval)
        else:
            publish_punch(client, args.student or "STU-101", args.name or "Aarav Sharma", args.room, args.type)
    finally:
        stop_event.set()
        try:
            client.disconnect()
        except Exception:
            pass
        try:
            client.loop_stop()
        except Exception:
            pass
        print("MQTT connection closed gracefully.")


if __name__ == "__main__":
    main()
