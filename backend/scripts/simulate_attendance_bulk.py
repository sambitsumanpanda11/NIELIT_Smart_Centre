"""Fill all classrooms and labs to a target attendance rate of SIM students.

Save in backend\\scripts, next to simulate_attendance_mqtt.py.
    python scripts\\simulate_attendance_bulk.py                  # dry run
    python scripts\\simulate_attendance_bulk.py --publish        # ENTRY events
    python scripts\\simulate_attendance_bulk.py --exit --publish # send everyone out
"""
import argparse
import random
import time
from collections import Counter
from datetime import datetime

import simulate_attendance_mqtt as base


def active_sim_ids():
    db = base.SessionLocal()
    try:
        rows = db.query(base.Student.student_id).filter(
            base.Student.student_id.ilike("SIM-%"),
            base.func.lower(base.Student.status) == "active",
        ).all()
        return [r[0] for r in rows]
    finally:
        db.close()


def currently_inside(ids):
    """Return {student_id: room_id} for students whose latest punch today is ENTRY."""
    db = base.SessionLocal()
    try:
        log = base.AttendanceLog
        start = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
        rows = (
            db.query(log.student_id, log.room_id, log.punch_type)
            .filter(log.student_id.in_(ids), log.punch_timestamp >= start)
            .order_by(log.punch_timestamp, log.id)
            .all()
        )
    finally:
        db.close()
    latest = {r.student_id: (r.room_id, str(r.punch_type).upper()) for r in rows}
    return {s: room for s, (room, punch) in latest.items() if punch == "ENTRY"}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--rate", type=float, default=83, help="80 to 85 percent")
    parser.add_argument("--duration", type=float, default=60, help="seconds")
    parser.add_argument("--exit", action="store_true")
    parser.add_argument("--publish", action="store_true")
    args = parser.parse_args()
    if not 80 <= args.rate <= 85:
        parser.error("--rate must be between 80 and 85.")
    if args.duration <= 0:
        parser.error("--duration must be above 0.")

    rooms, safe = base.discover_simulation_data()
    ids = active_sim_ids()
    inside = currently_inside(ids)
    if not rooms or not ids:
        raise SystemExit("No eligible rooms or SIM students found.")

    if args.exit:
        punch = "EXIT"
        plan = list(inside.items())
    else:
        punch = "ENTRY"
        target = round(len(ids) * args.rate / 100)
        need = min(max(target - len(inside), 0), len(safe))
        chosen = random.sample(safe, need)
        # Round-robin: rooms fill together.
        plan = [(s, rooms[i % len(rooms)].id) for i, s in enumerate(chosen)]
        total = len(inside) + need
        print(f"SIM students: {len(ids)} | Already inside: {len(inside)}")
        print(f"Inside after run: {total} ({total / len(ids):.1%})")

    names = {r.id: r.room_name for r in rooms}
    for room_id, count in sorted(Counter(r for _, r in plan).items()):
        print(f"{names.get(room_id, room_id)}: {count} {punch}")
    print("Total events:", len(plan))

    if not plan:
        print("Nothing to send.")
        return
    if not args.publish:
        print("DRY RUN. Nothing published.")
        return

    gap = args.duration / len(plan)
    client, broker, port, topic = base.create_publisher()
    try:
        client.connect(broker, port, keepalive=60)
        client.loop_start()
        start = time.monotonic()
        for i, (student_id, room_id) in enumerate(plan):
            time.sleep(max(0, start + i * gap - time.monotonic()))
            base.publish_event(client, topic, student_id, room_id, punch)
        print(f"Sent {len(plan)} events in {time.monotonic() - start:.0f} s.")
    finally:
        client.loop_stop()
        client.disconnect()


if __name__ == "__main__":
    main()
