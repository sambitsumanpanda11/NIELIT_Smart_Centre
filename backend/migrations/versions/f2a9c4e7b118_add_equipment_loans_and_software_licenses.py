"""Add equipment_loans (board issue/return history) and software_licenses (no stored status).

Revision ID: f2a9c4e7b118
Revises: e9b4d7a1c305
Create Date: 2026-12-26 22:05:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision = "f2a9c4e7b118"
down_revision = "e9b4d7a1c305"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)
    tables = set(insp.get_table_names())

    if "equipment_loans" not in tables:
        op.create_table(
            "equipment_loans",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("equipment_id", sa.Integer(), sa.ForeignKey("equipment.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("room_id", sa.Integer(), sa.ForeignKey("rooms.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("issued_to", sa.String(120), nullable=False),
            sa.Column("purpose", sa.String(200), nullable=True),
            sa.Column("issued_at", sa.DateTime(), nullable=False),
            sa.Column("returned_at", sa.DateTime(), nullable=True),
            sa.Column("status", sa.String(20), nullable=False, server_default="ISSUED"),
            sa.Column("performed_by", sa.String(120), nullable=False),
            sa.Column("notes", sa.String(300), nullable=True),
            sa.CheckConstraint("status IN ('ISSUED', 'RETURNED')", name="ck_equipment_loans_status"),
        )
        op.create_index(
            "uq_equipment_loans_one_active",
            "equipment_loans",
            ["equipment_id"],
            unique=True,
            postgresql_where=sa.text("status = 'ISSUED'"),
        )

    if "software_licenses" not in tables:
        op.create_table(
            "software_licenses",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("room_id", sa.Integer(), sa.ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False),
            sa.Column("tool_name", sa.String(120), nullable=False),
            sa.Column("vendor", sa.String(120), nullable=True),
            sa.Column("license_type", sa.String(80), nullable=True),
            sa.Column("seats", sa.Integer(), nullable=True),
            sa.Column("expiry_date", sa.Date(), nullable=True),
            sa.Column("notes", sa.String(300), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            sa.CheckConstraint("seats IS NULL OR seats >= 0", name="ck_software_licenses_seats_nonneg"),
        )


def downgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)
    tables = set(insp.get_table_names())
    if "software_licenses" in tables:
        op.drop_table("software_licenses")
    if "equipment_loans" in tables:
        op.drop_index("uq_equipment_loans_one_active", table_name="equipment_loans")
        op.drop_table("equipment_loans")
