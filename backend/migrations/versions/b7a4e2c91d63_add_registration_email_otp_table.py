"""add registration email OTP table

Revision ID: b7a4e2c91d63
Revises: 5d1bb0b94c8f
Create Date: 2026-12-19
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision: str = "b7a4e2c91d63"
down_revision: Union[str, Sequence[str], None] = "5d1bb0b94c8f"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create the registration OTP table only when it is missing."""

    bind = op.get_bind()
    inspector = inspect(bind)

    if inspector.has_table("registration_email_otps"):
        print(
            "registration_email_otps already exists; "
            "preserving existing table and records."
        )
        return

    op.create_table(
        "registration_email_otps",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("email_lookup_hash", sa.String(length=64), nullable=False),
        sa.Column("otp_hash", sa.String(length=64), nullable=False),
        sa.Column("verification_token_hash", sa.String(length=64), nullable=True),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("last_sent_at", sa.DateTime(), nullable=False),
        sa.Column("verified_at", sa.DateTime(), nullable=True),
        sa.Column("used_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )

    op.create_index(
        "ix_registration_email_otps_id",
        "registration_email_otps",
        ["id"],
        unique=False,
    )
    op.create_index(
        "ix_registration_email_otps_email_lookup_hash",
        "registration_email_otps",
        ["email_lookup_hash"],
        unique=True,
    )
    op.create_index(
        "ix_registration_email_otps_verification_token_hash",
        "registration_email_otps",
        ["verification_token_hash"],
        unique=False,
    )


def downgrade() -> None:
    """Intentionally preserve this table to avoid deleting pre-existing OTP data.

    The table existed in the main database before this migration was introduced.
    Dropping it here could destroy existing registration verification records.
    """
    pass
