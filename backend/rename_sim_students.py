"""Give SIM-* students names from names.csv (one name per line, no header).

Run from the backend folder:
    python rename_sim_students.py           # preview only
    python rename_sim_students.py --apply   # save changes

student_id is not changed, so simulated records stay identifiable.
"""
import csv
import sys
from pathlib import Path

from dotenv import load_dotenv

BASE = Path(__file__).resolve().parent
load_dotenv(BASE / ".env")

from app.database import SessionLocal  # adjust if database.py uses another name
from app.models.database_models import Student


def main():
    apply = "--apply" in sys.argv

    with open(BASE / "names.csv", newline="", encoding="utf-8-sig") as f:
        names = [row[0].strip() for row in csv.reader(f) if row and row[0].strip()]

    db = SessionLocal()
    try:
        # ORM access is needed so the encrypted name field works correctly.
        students = (
            db.query(Student)
            .filter(Student.student_id.like("SIM-%"))
            .order_by(Student.student_id)
            .all()
        )
        print(f"SIM students: {len(students)} | Names supplied: {len(names)}")

        for student, name in zip(students, names):
            print(f"{student.student_id}: {student.student_name} -> {name}")
            if apply:
                student.student_name = name

        if apply:
            db.commit()
            print("Saved.")
        else:
            print("Preview only. Nothing changed.")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()
