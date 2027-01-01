"""
Idempotent migration script to:
1. Ensure all foreign keys referencing `users(id)` use `ON UPDATE CASCADE` (preserving `ON DELETE` rules).
2. Compact existing User IDs in ascending order (`1..N`) without gaps (e.g., #21 -> #9).
3. Synchronize `users_id_seq` so the next created user receives `MAX(id) + 1`.
"""

import sys
from pathlib import Path

from sqlalchemy import text

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.database import engine


def run_migration():
    with engine.begin() as conn:
        fks = conn.execute(
            text(
                "SELECT conname, conrelid::regclass::text AS table_name, "
                "confupdtype, pg_get_constraintdef(oid) AS cdef "
                "FROM pg_constraint "
                "WHERE confrelid = to_regclass('users') AND contype = 'f'"
            )
        ).mappings().all()

        for fk in fks:
            if fk["confupdtype"] != "c":
                cdef = fk["cdef"]
                if "ON UPDATE" in cdef.upper():
                    continue
                new_def = f"{cdef} ON UPDATE CASCADE"
                print(f"Updating FK {fk['conname']} on {fk['table_name']} -> ON UPDATE CASCADE")
                conn.execute(text(f'ALTER TABLE {fk["table_name"]} DROP CONSTRAINT "{fk["conname"]}"'))
                conn.execute(text(f'ALTER TABLE {fk["table_name"]} ADD CONSTRAINT "{fk["conname"]}" {new_def}'))

        rows = conn.execute(text("SELECT id, username FROM users ORDER BY id ASC")).fetchall()
        moved = 0
        for idx, (old_id, username) in enumerate(rows, start=1):
            if old_id != idx:
                print(f"Renumbering user '{username}' from #{old_id} -> #{idx}")
                conn.execute(text("UPDATE users SET id = :new_id WHERE id = :old_id"), {"new_id": idx, "old_id": old_id})
                moved += 1

        max_id = len(rows)
        if max_id > 0:
            conn.execute(text("SELECT setval(pg_get_serial_sequence('users', 'id'), :max_id, true)"), {"max_id": max_id})
        else:
            conn.execute(text("SELECT setval(pg_get_serial_sequence('users', 'id'), 1, false)"))

        print(f"Migration complete: {len(rows)} users stored sequentially #1..#{max_id} (moved {moved}).")


if __name__ == "__main__":
    run_migration()
