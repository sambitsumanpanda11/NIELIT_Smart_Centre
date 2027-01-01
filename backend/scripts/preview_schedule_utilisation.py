import sys
from pathlib import Path

# Add the backend directory to Python's import path
BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from datetime import datetime, time

import pandas as pd
from sqlalchemy import text

from app.database import SessionLocal

import pandas as pd
from sqlalchemy import text

from app.database import SessionLocal


# NIELIT Smart Centre operating hours
OPENING_TIME = time(7, 0)
CLOSING_TIME = time(18, 0)
AVAILABLE_HOURS = 11


def convert_to_time(value):
    """Convert a database time value into a Python time object."""
    if isinstance(value, time):
        return value
    return time.fromisoformat(str(value))


def merge_intervals(intervals):
    """Merge overlapping or adjoining time intervals."""
    if not intervals:
        return 0

    intervals.sort(key=lambda item: item[0])

    merged = []
    current_start, current_end = intervals[0]

    for start, end in intervals[1:]:
        if start <= current_end:
            current_end = max(current_end, end)
        else:
            merged.append((current_start, current_end))
            current_start, current_end = start, end

    merged.append((current_start, current_end))

    total_seconds = sum(
        (end - start).total_seconds()
        for start, end in merged
    )

    return total_seconds / 3600


def main():
    db = SessionLocal()

    try:
        # Read all room IDs.
        rooms = db.execute(
            text("SELECT id FROM rooms ORDER BY id")
        ).mappings().all()

        # Read scheduled sessions only.
        schedules = db.execute(
            text("""
                SELECT
                    id,
                    room_id,
                    schedule_date,
                    start_time,
                    end_time,
                    status
                FROM schedules
                WHERE LOWER(TRIM(COALESCE(status, ''))) = 'scheduled'
                ORDER BY schedule_date, room_id, start_time
            """)
        ).mappings().all()

        if not rooms:
            print("No rooms found in the rooms table.")
            return

        if not schedules:
            print("No scheduled sessions found.")
            return

        # Identify dates containing at least one scheduled session.
        schedule_dates = sorted({
            row["schedule_date"] for row in schedules
        })

        # Group schedule records by room and date.
        grouped = {}

        for row in schedules:
            key = (row["room_id"], row["schedule_date"])
            grouped.setdefault(key, []).append(row)

        results = []

        # Generate a row for every room on every date with schedules.
        for schedule_date in schedule_dates:
            for room in rooms:
                room_id = room["id"]
                key = (room_id, schedule_date)

                room_schedules = grouped.get(key, [])
                intervals = []

                raw_hours = 0
                outside_hours = 0
                valid_schedule_count = 0

                opening = datetime.combine(
                    schedule_date, OPENING_TIME
                )
                closing = datetime.combine(
                    schedule_date, CLOSING_TIME
                )

                for session in room_schedules:
                    start_time = convert_to_time(
                        session["start_time"]
                    )
                    end_time = convert_to_time(
                        session["end_time"]
                    )

                    start = datetime.combine(
                        schedule_date, start_time
                    )
                    end = datetime.combine(
                        schedule_date, end_time
                    )

                    # Ignore invalid or zero-length sessions.
                    if end <= start:
                        print(
                            f"Warning: Invalid session ID "
                            f"{session['id']} ignored."
                        )
                        continue

                    valid_schedule_count += 1
                    raw_hours += (
                        end - start
                    ).total_seconds() / 3600

                    # Clip the session to 07:00–18:00.
                    clipped_start = max(start, opening)
                    clipped_end = min(end, closing)

                    clipped_duration = max(
                        0,
                        (clipped_end - clipped_start).total_seconds()
                    )

                    outside_hours += (
                        (end - start).total_seconds()
                        - clipped_duration
                    ) / 3600

                    if clipped_end > clipped_start:
                        intervals.append(
                            (clipped_start, clipped_end)
                        )

                # Calculate occupied hours after merging overlaps.
                occupied_hours = merge_intervals(intervals)

                utilisation = (
                    occupied_hours / AVAILABLE_HOURS
                ) * 100

                # Difference between summed session hours and
                # actual occupied hours represents overlapping time.
                overlap_hours = max(
                    0, raw_hours - occupied_hours
                )

                results.append({
                    "room_id": room_id,
                    "utilisation_date": schedule_date,
                    "available_hours": AVAILABLE_HOURS,
                    "occupied_hours": round(occupied_hours, 2),
                    "utilisation_percentage": round(
                        utilisation, 2
                    ),
                    "schedule_count": valid_schedule_count,
                    "overlap_hours_removed": round(
                        overlap_hours, 2
                    ),
                    "outside_operating_hours": round(
                        outside_hours, 2
                    )
                })

        # Save a separate CSV preview. No database writes are performed.
        output = Path(__file__).resolve().parent.parent / (
            "schedule_utilisation_preview.csv"
        )

        df = pd.DataFrame(results)
        df.to_csv(output, index=False)

        print("\n========== UTILISATION PREVIEW ==========")
        print(df.to_string(index=False))

        print("\nTotal preview records:", len(df))
        print("Operating hours per day:", AVAILABLE_HOURS)
        print("Opening time:", OPENING_TIME)
        print("Closing time:", CLOSING_TIME)
        print("\nPreview saved to:")
        print(output)

        print(
            "\nIMPORTANT: This script only reads database records "
            "and creates a CSV. It does not modify PostgreSQL."
        )

    finally:
        db.close()


if __name__ == "__main__":
    main()