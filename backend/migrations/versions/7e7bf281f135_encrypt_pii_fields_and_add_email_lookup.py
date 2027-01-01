"""Encrypt PII fields and add email lookup

Revision ID: 7e7bf281f135
Revises: c4d95cf28af9
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

from app.core.encryption import (
    encrypt_pii,
    email_lookup_hash,
    normalize_email,
    is_encrypted,
)


revision: str = "7e7bf281f135"
down_revision: Union[str, Sequence[str], None] = "c4d95cf28af9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _change_column_to_text(table, column, old_type):
    op.alter_column(
        table,
        column,
        existing_type=old_type,
        type_=sa.Text(),
        postgresql_using=f"{column}::text",
    )


def _encrypt_column(connection, table, column):
    rows = connection.execute(
        sa.text(f'SELECT id, "{column}" FROM "{table}"')
    ).mappings().all()

    for row in rows:
        value = row[column]

        if value is None or value == "":
            continue

        if is_encrypted(value):
            raise RuntimeError(
                f"Unexpected encrypted value found in {table}.{column}. "
                "Stopping to avoid double encryption."
            )

        if hasattr(value, "isoformat"):
            value = value.isoformat()
        else:
            value = str(value)

        connection.execute(
            sa.text(
                f'UPDATE "{table}" SET "{column}" = :value WHERE id = :row_id'
            ),
            {
                "value": encrypt_pii(value),
                "row_id": row["id"],
            },
        )


def _backfill_user_emails(connection):
    rows = connection.execute(
        sa.text("SELECT id, email FROM users ORDER BY id")
    ).mappings().all()

    seen_hashes = set()

    for row in rows:
        email = row["email"]

        if not email or not str(email).strip():
            raise RuntimeError(
                "A user has an empty email. Migration stopped."
            )

        if is_encrypted(email):
            raise RuntimeError(
                "An encrypted user email was found before migration. "
                "Migration stopped."
            )

        normalized_email = normalize_email(str(email))
        lookup_hash = email_lookup_hash(normalized_email)

        if lookup_hash in seen_hashes:
            raise RuntimeError(
                "Duplicate normalized user emails detected. "
                "Migration stopped."
            )

        seen_hashes.add(lookup_hash)

        connection.execute(
            sa.text(
                """
                UPDATE users
                SET email = :encrypted_email,
                    email_lookup_hash = :lookup_hash
                WHERE id = :user_id
                """
            ),
            {
                "encrypted_email": encrypt_pii(normalized_email),
                "lookup_hash": lookup_hash,
                "user_id": row["id"],
            },
        )


def upgrade() -> None:
    """Encrypt existing personal information and add email blind indexes."""

    # Confirm that encryption keys are configured before changing the schema.
    # These calls validate the keys without exposing their values.
    email_lookup_hash("migration-key-check@example.invalid")
    encrypt_pii("migration-key-check")

    # Add the blind-index column as nullable while existing rows are populated.
    op.add_column(
        "users",
        sa.Column("email_lookup_hash", sa.String(length=64), nullable=True),
    )

    # Widen encrypted VARCHAR columns to TEXT. AES-GCM ciphertext is longer
    # than the original plaintext and must not be constrained by old lengths.
    _change_column_to_text("users", "email", sa.String(length=150))
    _change_column_to_text("users", "full_name", sa.String(length=150))
    _change_column_to_text("users", "mobile_number", sa.String(length=20))
    _change_column_to_text("users", "gender", sa.String(length=20))
    _change_column_to_text("users", "date_of_birth", sa.Date())

    for column, old_type in [
        ("full_name", sa.String(length=150)),
        ("email", sa.String(length=150)),
        ("phone", sa.String(length=20)),
        ("specialization", sa.String(length=150)),
    ]:
        _change_column_to_text("faculty", column, old_type)

    for column, old_type in [
        ("student_name", sa.String(length=120)),
        ("email", sa.String(length=150)),
        ("phone", sa.String(length=30)),
        ("biometric_card_uid", sa.String(length=64)),
    ]:
        _change_column_to_text("students", column, old_type)

    _change_column_to_text(
        "attendance_logs", "student_name", sa.String(length=120)
    )

    _change_column_to_text(
        "user_sessions", "ip_address", sa.String(length=64)
    )
    _change_column_to_text(
        "user_sessions", "user_agent", sa.String(length=255)
    )

    _change_column_to_text(
        "admin_audit_logs", "ip_address", sa.String(length=64)
    )

    for column in ["batch_name", "faculty_name", "session_title"]:
        old_length = 150 if column == "session_title" else 120
        _change_column_to_text(
            "free_slot_bookings",
            column,
            sa.String(length=old_length),
        )

    _change_column_to_text(
        "notification_preferences",
        "recipient_email",
        sa.String(length=150),
    )
    _change_column_to_text(
        "notification_dispatch_logs",
        "recipient_email",
        sa.String(length=150),
    )

    connection = op.get_bind()

    # Encrypt email and populate its deterministic HMAC lookup value.
    _backfill_user_emails(connection)

    # Encrypt the remaining personal-information fields.
    columns_to_encrypt = {
        "users": [
            "full_name",
            "mobile_number",
            "gender",
            "date_of_birth",
            "address",
            "status_reason",
        ],
        "faculty": [
            "full_name",
            "email",
            "phone",
            "specialization",
        ],
        "students": [
            "student_name",
            "email",
            "phone",
            "biometric_card_uid",
        ],
        "attendance_logs": [
            "student_name",
        ],
        "user_sessions": [
            "ip_address",
            "user_agent",
        ],
        "admin_audit_logs": [
            "details",
            "ip_address",
        ],
        "free_slot_bookings": [
            "batch_name",
            "faculty_name",
            "session_title",
        ],
        "notification_preferences": [
            "recipient_email",
        ],
        "notification_dispatch_logs": [
            "recipient_email",
            "detail",
        ],
    }

    for table, columns in columns_to_encrypt.items():
        for column in columns:
            _encrypt_column(connection, table, column)

    # Enforce the lookup index only after every existing user has a hash.
    op.alter_column(
        "users",
        "email_lookup_hash",
        existing_type=sa.String(length=64),
        nullable=False,
    )

    op.create_index(
        "ix_users_email_lookup_hash",
        "users",
        ["email_lookup_hash"],
        unique=True,
    )

    # Remove the old uniqueness index on randomized encrypted email values.
    op.drop_index("ix_users_email", table_name="users")


def downgrade() -> None:
    """
    Automatic downgrade is intentionally disabled.

    Restore the pre-migration database backup if you need to roll back.
    This avoids accidentally losing data or reverting encrypted columns
    without a deliberate, separately tested decryption procedure.
    """
    raise RuntimeError(
        "This encryption migration cannot be automatically downgraded. "
        "Restore the verified pre-encryption database backup instead."
    )