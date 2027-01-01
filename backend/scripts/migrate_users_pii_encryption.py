"""
Idempotent database schema & data migration script for PII encryption at rest:
1. Adds `users.email_lookup_hash VARCHAR(64)` and drops legacy unique constraint on `users.email`.
2. Converts every `EncryptedText` and `EncryptedDate` column across all tables to PostgreSQL `TEXT`
   so AES-GCM `enc:v1:...` ciphertexts never fail length or DATE type checks.
3. Backfills `users.email_lookup_hash` and encrypts any legacy plaintext values across all encrypted columns.
4. Enforces NOT NULL + UNIQUE index on `users.email_lookup_hash`.
"""

import sys
from datetime import date, datetime
from pathlib import Path

from sqlalchemy import inspect, text

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.encrypted_types import EncryptedDate, EncryptedText
from app.core.encryption import (
    decrypt_pii,
    email_lookup_hash,
    encrypt_pii,
    is_encrypted,
    normalize_email,
)
from app.database import Base, engine
import app.models.database_models  # noqa: F401 - register all ORM models


def run_migration():
    insp = inspect(engine)
    existing_tables = set(insp.get_table_names())

    with engine.begin() as conn:
        user_cols = {c["name"]: c for c in insp.get_columns("users")}
        if "email_lookup_hash" not in user_cols:
            print("Adding column users.email_lookup_hash...")
            conn.execute(text("ALTER TABLE users ADD COLUMN email_lookup_hash VARCHAR(64)"))

        # Drop legacy unique constraint directly on plaintext users.email
        for uc in insp.get_unique_constraints("users"):
            if uc.get("column_names") == ["email"] and uc.get("name"):
                print(f"Dropping legacy unique constraint {uc['name']} on users.email...")
                conn.execute(text(f'ALTER TABLE users DROP CONSTRAINT IF EXISTS "{uc["name"]}"'))

        # Convert every EncryptedText / EncryptedDate column in existing DB tables to TEXT
        for tbl_name, tbl in Base.metadata.tables.items():
            if tbl_name not in existing_tables:
                continue
            db_cols = {c["name"]: str(c["type"]).upper() for c in insp.get_columns(tbl_name)}
            for col in tbl.columns:
                if isinstance(col.type, EncryptedDate) and col.name in db_cols and "TEXT" not in db_cols[col.name]:
                    print(f"Converting {tbl_name}.{col.name} ({db_cols[col.name]}) -> TEXT...")
                    conn.execute(
                        text(
                            f"ALTER TABLE {tbl_name} ALTER COLUMN {col.name} TYPE TEXT "
                            f"USING CASE WHEN {col.name} IS NULL THEN NULL ELSE to_char({col.name}, 'YYYY-MM-DD') END"
                        )
                    )
                elif isinstance(col.type, EncryptedText) and col.name in db_cols and "TEXT" not in db_cols[col.name]:
                    print(f"Converting {tbl_name}.{col.name} ({db_cols[col.name]}) -> TEXT...")
                    conn.execute(text(f"ALTER TABLE {tbl_name} ALTER COLUMN {col.name} TYPE TEXT"))

        # Backfill users.email_lookup_hash and encrypt legacy plaintext rows in all affected tables
        user_rows = conn.execute(
            text(
                "SELECT id, email, email_lookup_hash, full_name, mobile_number, "
                "gender, date_of_birth, address, status_reason FROM users"
            )
        ).mappings().all()

        user_updated = 0
        for row in user_rows:
            raw_email = row["email"]
            plain_email = decrypt_pii(raw_email) if is_encrypted(raw_email) else raw_email
            norm_email = normalize_email(plain_email)
            computed_hash = email_lookup_hash(norm_email)

            updates = {}
            if not is_encrypted(raw_email) or plain_email != norm_email:
                updates["email"] = encrypt_pii(norm_email)
            if row["email_lookup_hash"] != computed_hash:
                updates["email_lookup_hash"] = computed_hash

            for field in ("full_name", "mobile_number", "gender", "address", "status_reason"):
                val = row[field]
                if val is not None and val != "" and not is_encrypted(val):
                    updates[field] = encrypt_pii(str(val))

            dob_val = row["date_of_birth"]
            if dob_val is not None and dob_val != "" and not is_encrypted(dob_val):
                if isinstance(dob_val, (date, datetime)):
                    dob_str = dob_val.date().isoformat() if isinstance(dob_val, datetime) else dob_val.isoformat()
                else:
                    dob_str = str(dob_val)
                updates["date_of_birth"] = encrypt_pii(dob_str)

            if updates:
                set_clause = ", ".join(f"{k} = :{k}" for k in updates)
                updates["row_id"] = row["id"]
                conn.execute(text(f"UPDATE users SET {set_clause} WHERE id = :row_id"), updates)
                user_updated += 1

        conn.execute(text("ALTER TABLE users ALTER COLUMN email_lookup_hash SET NOT NULL"))
        conn.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email_lookup_hash "
                "ON users (email_lookup_hash)"
            )
        )

        # Encrypt remaining non-user tables' plaintext PII columns
        for tbl_name, tbl in Base.metadata.tables.items():
            if tbl_name == "users" or tbl_name not in existing_tables:
                continue
            enc_cols = [c.name for c in tbl.columns if isinstance(c.type, EncryptedText)]
            if not enc_cols:
                continue
            col_list = ", ".join(["id"] + enc_cols)
            rows = conn.execute(text(f"SELECT {col_list} FROM {tbl_name}")).mappings().all()
            tbl_updated = 0
            for row in rows:
                updates = {}
                for c_name in enc_cols:
                    val = row[c_name]
                    if val is not None and val != "" and not is_encrypted(val):
                        updates[c_name] = encrypt_pii(str(val))
                if updates:
                    set_clause = ", ".join(f"{k} = :{k}" for k in updates)
                    updates["row_id"] = row["id"]
                    conn.execute(text(f"UPDATE {tbl_name} SET {set_clause} WHERE id = :row_id"), updates)
                    tbl_updated += 1
            if tbl_updated:
                print(f"Encrypted {tbl_updated} legacy plaintext row(s) in {tbl_name}.")

    print(f"PII migration complete: updated {user_updated} of {len(user_rows)} user row(s).")


if __name__ == "__main__":
    run_migration()
