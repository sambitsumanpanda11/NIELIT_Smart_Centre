"""Add nullable faculty_id FK to batches table (never auto-filled for existing rows).

Revision ID: b8d4f1a9c203
Revises: a7c3e9d2b541
Create Date: 2026-12-27 12:42:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


# revision identifiers, used by Alembic.
revision = "b8d4f1a9c203"
down_revision = "a7c3e9d2b541"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)
    batch_cols = {c["name"] for c in insp.get_columns("batches")}
    if "faculty_id" not in batch_cols:
        op.add_column(
            "batches",
            sa.Column(
                "faculty_id",
                sa.Integer(),
                sa.ForeignKey("faculty.id", ondelete="SET NULL"),
                nullable=True,
            ),
        )
        op.create_index("ix_batches_faculty_id", "batches", ["faculty_id"])


def downgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)
    batch_cols = {c["name"] for c in insp.get_columns("batches")}
    if "faculty_id" in batch_cols:
        indexes = {idx["name"] for idx in insp.get_indexes("batches")}
        if "ix_batches_faculty_id" in indexes:
            op.drop_index("ix_batches_faculty_id", table_name="batches")
        op.drop_column("batches", "faculty_id")
