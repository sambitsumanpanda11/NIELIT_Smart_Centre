"""add automatic PC occupancy sessions

Revision ID: ca1ed3f206f7
Revises: 30acb3b433b8
Create Date: 2026-12-21

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "ca1ed3f206f7"
down_revision: Union[str, Sequence[str], None] = "30acb3b433b8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "pc_occupancy_sessions",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("equipment_id", sa.Integer(), nullable=False),
        sa.Column("student_id", sa.String(length=40), nullable=False),
        sa.Column("room_id", sa.Integer(), nullable=False),
        sa.Column("allocated_at", sa.DateTime(), nullable=False),
        sa.Column("released_at", sa.DateTime(), nullable=True),
        sa.Column(
            "status",
            sa.String(length=20),
            server_default="ACTIVE",
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["equipment_id"],
            ["equipment.id"],
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["room_id"],
            ["rooms.id"],
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_index(
        "ix_pc_occupancy_sessions_equipment_id",
        "pc_occupancy_sessions",
        ["equipment_id"],
        unique=False,
    )
    op.create_index(
        "ix_pc_occupancy_sessions_id",
        "pc_occupancy_sessions",
        ["id"],
        unique=False,
    )
    op.create_index(
        "ix_pc_occupancy_sessions_room_id",
        "pc_occupancy_sessions",
        ["room_id"],
        unique=False,
    )
    op.create_index(
        "ix_pc_occupancy_sessions_student_id",
        "pc_occupancy_sessions",
        ["student_id"],
        unique=False,
    )

    op.create_index(
        "uq_pc_occupancy_active_equipment",
        "pc_occupancy_sessions",
        ["equipment_id"],
        unique=True,
        postgresql_where=sa.text("status = 'ACTIVE'"),
    )
    op.create_index(
        "uq_pc_occupancy_active_student_room",
        "pc_occupancy_sessions",
        ["student_id", "room_id"],
        unique=True,
        postgresql_where=sa.text("status = 'ACTIVE'"),
    )


def downgrade() -> None:
    op.drop_index(
        "uq_pc_occupancy_active_student_room",
        table_name="pc_occupancy_sessions",
    )
    op.drop_index(
        "uq_pc_occupancy_active_equipment",
        table_name="pc_occupancy_sessions",
    )

    op.drop_index(
        "ix_pc_occupancy_sessions_student_id",
        table_name="pc_occupancy_sessions",
    )
    op.drop_index(
        "ix_pc_occupancy_sessions_room_id",
        table_name="pc_occupancy_sessions",
    )
    op.drop_index(
        "ix_pc_occupancy_sessions_id",
        table_name="pc_occupancy_sessions",
    )
    op.drop_index(
        "ix_pc_occupancy_sessions_equipment_id",
        table_name="pc_occupancy_sessions",
    )

    op.drop_table("pc_occupancy_sessions")
