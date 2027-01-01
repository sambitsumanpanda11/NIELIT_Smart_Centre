
import sys
import csv
from pathlib import Path
from sqlalchemy import text

# Add backend directory to Python import path
BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.database import SessionLocal


CSV_FILE = BACKEND_DIR / "schedule_utilisation_preview.csv"

INSERT_QUERY = text("""
    INSERT INTO room_utilisation_history (
        room_id,
        utilisation_date,
        available_hours,
        occupied_hours,
        utilisation_percentage,
        schedule_count
    )
    VALUES (
        :room_id,
        :utilisation_date,
        :available_hours,
        :occupied_hours,
        :utilisation_percentage,
        :schedule_count
    )
    ON CONFLICT (room_id, utilisation_date)
    DO UPDATE SET
        available_hours = EXCLUDED.available_hours,
        occupied_hours = EXCLUDED.occupied_hours,
        utilisation_percentage = EXCLUDED.utilisation_percentage,
        schedule_count = EXCLUDED.schedule_count,
        generated_at = CURRENT_TIMESTAMP;
""")


def main():
    if not CSV_FILE.exists():
        print("ERROR: Preview CSV not found:")
        print(CSV_FILE)
        return

    records = []

    # Read and validate the preview CSV
    with open(CSV_FILE, "r", newline="", encoding="utf-8") as file:
        reader = csv.DictReader(file)

        required_columns = {
            "room_id",
            "utilisation_date",
            "available_hours",
            "occupied_hours",
            "utilisation_percentage",
            "schedule_count"
        }

        if not required_columns.issubset(reader.fieldnames or []):
            raise ValueError("CSV is missing required columns.")

        for row in reader:
            record = {
                "room_id": int(row["room_id"]),
                "utilisation_date": row["utilisation_date"],
                "available_hours": float(row["available_hours"]),
                "occupied_hours": float(row["occupied_hours"]),
                "utilisation_percentage": float(
                    row["utilisation_percentage"]
                ),
                "schedule_count": int(row["schedule_count"])
            }

            if record["available_hours"] != 11:
                raise ValueError(
                    f"Unexpected available hours for room "
                    f"{record['room_id']}."
                )

            if not (
                0 <= record["occupied_hours"]
                <= record["available_hours"]
            ):
                raise ValueError("Invalid occupied hours.")

            if record["schedule_count"] < 0:
                raise ValueError("Invalid schedule count.")

            expected_percentage = (
                record["occupied_hours"]
                / record["available_hours"]
            ) * 100

            if abs(
                expected_percentage
                - record["utilisation_percentage"]
            ) > 0.02:
                raise ValueError(
                    f"Utilisation percentage mismatch for "
                    f"room {record['room_id']} on "
                    f"{record['utilisation_date']}."
                )

            records.append(record)

    if not records:
        print("No records found in preview CSV.")
        return

    db = SessionLocal()

    try:
        # One transaction: either all records are imported or none are.
        with db.begin():
            db.execute(INSERT_QUERY, records)

        print("\n========== IMPORT SUCCESSFUL ==========")
        print("Records processed:", len(records))
        print("Destination: room_utilisation_history")
        print("Existing matching dates were updated safely.")
        print("Existing resource_utilisation was not modified.")

    except Exception as error:
        print("\nIMPORT FAILED:")
        print(str(error))
        print("The transaction was rolled back.")

    finally:
        db.close()


if __name__ == "__main__":
    main()
