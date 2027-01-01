"""Regression test: an old HTTP record must NOT turn today's simulated figures into 'Mixed'."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.database import SessionLocal
from app.routers.biometrics import get_classes_biometric_attendance


def main():
    db = SessionLocal()
    try:
        # 1. Today (unfiltered live view): old HTTP record on 2026-12-22 MUST NOT make today 'Mixed'
        today = get_classes_biometric_attendance(start_date=None, end_date=None, db=db)
        print("TODAY:", today["data_source_label"], today["data_source_counts"], today["data_sources"])
        assert today["data_source_label"] in ("Simulation", "No logs"), (
            f"Old HTTP record polluted today's label: {today['data_source_label']}"
        )
        assert today["data_source_counts"]["real"] == 0

        # 2. Range including 2026-12-22: MUST be 'Mixed' with exact counts
        hist = get_classes_biometric_attendance(start_date="2026-12-22", end_date="2026-12-22", db=db)
        print("2026-12-22:", hist["data_source_label"], hist["data_source_counts"], hist["data_sources"])
        assert hist["data_source_label"] == "Mixed"
        assert hist["data_source_counts"]["real"] == 1
        assert hist["data_source_counts"]["simulated"] > 0

        # 3. Date with no logs (e.g. 2026-10-01): MUST be 'No logs'
        empty = get_classes_biometric_attendance(start_date="2026-10-01", end_date="2026-10-01", db=db)
        print("2026-10-01:", empty["data_source_label"], empty["data_source_counts"])
        assert empty["data_source_label"] == "No logs"
        assert empty["data_source_counts"] == {"simulated": 0, "real": 0}

        print("ALL SOURCE LABEL SCOPING TESTS PASSED.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
