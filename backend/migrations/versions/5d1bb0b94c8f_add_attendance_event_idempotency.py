
"""add attendance event idempotency

Revision ID: 5d1bb0b94c8f
Revises: c8d19c034d3a
Create Date: 2026-12-19 12:48:47.963737
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "5d1bb0b94c8f"
down_revision: Union[str, Sequence[str], None] = "c8d19c034d3a"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add event ID support for duplicate attendance prevention."""

    op.add_column(
        "attendance_logs",
        sa.Column("event_id", sa.String(length=36), nullable=True),
    )

    op.create_index(
        "ix_attendance_logs_event_id",
        "attendance_logs",
        ["event_id"],
        unique=True,
    )


def downgrade() -> None:
    """Remove attendance event ID support."""

    op.drop_index(
        "ix_attendance_logs_event_id",
        table_name="attendance_logs",
    )

    op.drop_column("attendance_logs", "event_id")
