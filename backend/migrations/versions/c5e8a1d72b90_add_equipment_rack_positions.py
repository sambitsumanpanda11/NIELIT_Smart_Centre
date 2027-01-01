"""Add nullable rack_code, u_start, and u_height columns to equipment with bounds and all-or-none checks.

Revision ID: c5e8a1d72b90
Revises: a4c7e9b21f05
Create Date: 2026-12-26 20:15:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision = "c5e8a1d72b90"
down_revision = "a4c7e9b21f05"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)
    cols = {c["name"] for c in insp.get_columns("equipment")}

    if "rack_code" not in cols:
        op.add_column("equipment", sa.Column("rack_code", sa.String(length=30), nullable=True))
    if "u_start" not in cols:
        op.add_column("equipment", sa.Column("u_start", sa.Integer(), nullable=True))
    if "u_height" not in cols:
        op.add_column("equipment", sa.Column("u_height", sa.Integer(), nullable=True))

    existing_checks = {c["name"] for c in insp.get_check_constraints("equipment")}
    if "ck_equipment_rack_all_or_none" not in existing_checks:
        op.create_check_constraint(
            "ck_equipment_rack_all_or_none",
            "equipment",
            "(rack_code IS NULL AND u_start IS NULL AND u_height IS NULL) OR "
            "(rack_code IS NOT NULL AND u_start IS NOT NULL AND u_height IS NOT NULL)",
        )
    if "ck_equipment_u_start_range" not in existing_checks:
        op.create_check_constraint(
            "ck_equipment_u_start_range",
            "equipment",
            "u_start IS NULL OR (u_start >= 1 AND u_start <= 42)",
        )
    if "ck_equipment_u_height_range" not in existing_checks:
        op.create_check_constraint(
            "ck_equipment_u_height_range",
            "equipment",
            "u_height IS NULL OR (u_height >= 1 AND u_height <= 42)",
        )
    if "ck_equipment_u_end_range" not in existing_checks:
        op.create_check_constraint(
            "ck_equipment_u_end_range",
            "equipment",
            "u_start IS NULL OR u_height IS NULL OR (u_start + u_height - 1 <= 42)",
        )


def downgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)
    existing_checks = {c["name"] for c in insp.get_check_constraints("equipment")}
    for name in (
        "ck_equipment_u_end_range",
        "ck_equipment_u_height_range",
        "ck_equipment_u_start_range",
        "ck_equipment_rack_all_or_none",
    ):
        if name in existing_checks:
            op.drop_constraint(name, "equipment", type_="check")
    cols = {c["name"] for c in insp.get_columns("equipment")}
    for col in ("u_height", "u_start", "rack_code"):
        if col in cols:
            op.drop_column("equipment", col)
