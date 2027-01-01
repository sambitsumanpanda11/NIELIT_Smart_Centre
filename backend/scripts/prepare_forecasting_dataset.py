
import sys
from pathlib import Path

import pandas as pd
from sqlalchemy import text

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.database import SessionLocal


OUTPUT_FILE = BACKEND_DIR / "forecasting_dataset.csv"


def main():
    db = SessionLocal()

    try:
        query = text("""
            SELECT
                room_id,
                utilisation_date,
                available_hours,
                occupied_hours,
                utilisation_percentage,
                schedule_count,
                data_source
            FROM room_utilisation_history
            ORDER BY room_id, utilisation_date
        """)

        records = db.execute(query).mappings().all()

        if not records:
            raise ValueError(
                "No historical utilisation records found."
            )

        df = pd.DataFrame(records)

        # Convert columns to appropriate types.
        df["utilisation_date"] = pd.to_datetime(
            df["utilisation_date"]
        )

        numeric_columns = [
            "room_id",
            "available_hours",
            "occupied_hours",
            "utilisation_percentage",
            "schedule_count"
        ]

        for column in numeric_columns:
            df[column] = pd.to_numeric(
                df[column], errors="coerce"
            )

        # Remove invalid records.
        df = df.dropna(
            subset=[
                "room_id",
                "utilisation_date",
                "available_hours",
                "occupied_hours",
                "utilisation_percentage",
                "data_source"
            ]
        ).copy()

        # Keep Monday-Friday only.
        df = df[
            df["utilisation_date"].dt.dayofweek < 5
        ].copy()

        # Validate source labels.
        valid_sources = {"actual", "synthetic"}

        if not set(df["data_source"].unique()).issubset(
            valid_sources
        ):
            raise ValueError("Invalid data_source value found.")

        # Validate utilisation values.
        if (
            (df["available_hours"] <= 0).any()
            or (df["occupied_hours"] < 0).any()
            or (
                df["occupied_hours"] > df["available_hours"]
            ).any()
            or (
                (df["utilisation_percentage"] < 0)
                | (df["utilisation_percentage"] > 100)
            ).any()
        ):
            raise ValueError("Invalid utilisation values found.")

        # Prevent duplicate room/date records.
        if df.duplicated(
            subset=["room_id", "utilisation_date"]
        ).any():
            raise ValueError("Duplicate room/date records found.")

        df = df.sort_values(
            ["room_id", "utilisation_date"]
        ).reset_index(drop=True)

        # Calendar features.
        df["day_of_week"] = (
            df["utilisation_date"].dt.dayofweek
        )
        df["day_of_month"] = (
            df["utilisation_date"].dt.day
        )
        df["month"] = (
            df["utilisation_date"].dt.month
        )
        df["day_of_year"] = (
            df["utilisation_date"].dt.dayofyear
        )

        # Previous recorded utilisation for each room.
        df["previous_utilisation"] = (
            df.groupby("room_id")[
                "utilisation_percentage"
            ].shift(1)
        )

        # Rolling average using only previous observations.
        df["rolling_7_average"] = (
            df.groupby("room_id")[
                "utilisation_percentage"
            ]
            .transform(
                lambda values: values.shift(1).rolling(
                    window=7,
                    min_periods=1
                ).mean()
            )
        )

        # Put important columns first.
        columns = [
            "room_id",
            "utilisation_date",
            "data_source",
            "available_hours",
            "occupied_hours",
            "utilisation_percentage",
            "schedule_count",
            "day_of_week",
            "day_of_month",
            "month",
            "day_of_year",
            "previous_utilisation",
            "rolling_7_average"
        ]

        df = df[columns]

        # Export CSV.
        df.to_csv(OUTPUT_FILE, index=False)

        print("\nFORECASTING DATASET CREATED")
        print("---------------------------")
        print("Total records:", len(df))
        print(
            "Distinct dates:",
            df["utilisation_date"].nunique()
        )
        print("Rooms:", df["room_id"].nunique())
        print(
            "Date range:",
            df["utilisation_date"].min().date(),
            "to",
            df["utilisation_date"].max().date()
        )

        print("\nDATA SOURCE SUMMARY")

        print(
            df.groupby("data_source").agg(
                records=("room_id", "count"),
                distinct_dates=("utilisation_date", "nunique")
            )
        )

        print("\nMISSING VALUES")

        print(df.isnull().sum())

        print("\nOUTPUT FILE:")
        print(OUTPUT_FILE)

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


if __name__ == "__main__":
    main()
