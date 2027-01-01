
import random
from datetime import date

import pandas as pd
from sqlalchemy import text

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.database import SessionLocal


# --------------------------------------------------
# CONFIGURATION
# --------------------------------------------------

START_DATE = date(2026, 8, 3)
END_DATE = date(2026, 10, 30)

AVAILABLE_HOURS = 11.0
RANDOM_SEED = 42

random.seed(RANDOM_SEED)


# --------------------------------------------------
# GENERATE WEEKDAYS
# --------------------------------------------------

def get_weekdays():
    dates = pd.date_range(
        start=START_DATE,
        end=END_DATE,
        freq="B"
    )

    return [d.date() for d in dates]


# --------------------------------------------------
# GENERATE SYNTHETIC OCCUPANCY
# --------------------------------------------------

def generate_occupied_hours(room_id, current_date):
    """
    Create reproducible but varied synthetic
    occupancy values for development testing.
    """

    weekday = current_date.weekday()

    # Different general usage patterns by room.
    room_patterns = {
        1: 0.55,
        2: 0.75,
        3: 0.65,
        4: 0.40,
        5: 0.50
    }

    base_usage = room_patterns.get(room_id, 0.50)

    # Slight variation by weekday.
    weekday_factor = {
        0: 0.90,
        1: 1.00,
        2: 1.05,
        3: 0.95,
        4: 0.80
    }

    factor = weekday_factor[weekday]

    # Random variation.
    variation = random.uniform(-0.20, 0.20)

    occupied = (
        AVAILABLE_HOURS
        * base_usage
        * factor
        + AVAILABLE_HOURS * variation
    )

    return round(
        max(0.0, min(AVAILABLE_HOURS, occupied)),
        2
    )


# --------------------------------------------------
# MAIN DATABASE OPERATION
# --------------------------------------------------

def main():

    db = SessionLocal()

    try:

        # Get existing rooms.
        rooms = db.execute(
            text("SELECT id FROM rooms ORDER BY id")
        ).scalars().all()

        if not rooms:
            raise ValueError("No rooms found in database.")

        # Read existing actual history dates.
        existing_records = db.execute(
            text("""
                SELECT room_id, utilisation_date
                FROM room_utilisation_history
            """)
        ).mappings().all()

        existing_keys = {
            (row["room_id"], row["utilisation_date"])
            for row in existing_records
        }

        weekdays = get_weekdays()

        inserted = 0
        skipped = 0

        insert_query = text("""
            INSERT INTO room_utilisation_history (
                room_id,
                utilisation_date,
                available_hours,
                occupied_hours,
                utilisation_percentage,
                schedule_count,
                data_source
            )
            VALUES (
                :room_id,
                :utilisation_date,
                :available_hours,
                :occupied_hours,
                :utilisation_percentage,
                :schedule_count,
                'synthetic'
            )
            ON CONFLICT (room_id, utilisation_date)
            DO NOTHING
        """)

        # Generate synthetic history.
        for current_date in weekdays:

            for room_id in rooms:

                key = (room_id, current_date)

                if key in existing_keys:
                    skipped += 1
                    continue

                occupied = generate_occupied_hours(
                    room_id,
                    current_date
                )

                percentage = (
                    occupied / AVAILABLE_HOURS
                ) * 100

                db.execute(
                    insert_query,
                    {
                        "room_id": room_id,
                        "utilisation_date": current_date,
                        "available_hours": AVAILABLE_HOURS,
                        "occupied_hours": occupied,
                        "utilisation_percentage": round(
                            percentage, 2
                        ),
                        "schedule_count": 0
                    }
                )

                inserted += 1

        db.commit()

        print("\nSYNTHETIC HISTORY GENERATION COMPLETE")
        print("--------------------------------------")
        print("Rooms:", len(rooms))
        print("Weekdays:", len(weekdays))
        print("New synthetic records:", inserted)
        print("Existing records skipped:", skipped)

        # Show final source-wise summary.
        summary = db.execute(
            text("""
                SELECT
                    data_source,
                    COUNT(*) AS total_records,
                    COUNT(DISTINCT utilisation_date)
                        AS total_dates
                FROM room_utilisation_history
                GROUP BY data_source
                ORDER BY data_source
            """)
        ).mappings().all()

        print("\nDATABASE SUMMARY")

        for row in summary:
            print(
                row["data_source"],
                "| Records:", row["total_records"],
                "| Dates:", row["total_dates"]
            )

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


if __name__ == "__main__":
    main()
