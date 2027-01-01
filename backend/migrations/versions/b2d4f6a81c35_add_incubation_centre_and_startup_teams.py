"""Add Incubation Centre (INC-01) room (capacity 25) and startup_teams table.

Revision ID: b2d4f6a81c35
Revises: f1b3d5e79a24
Create Date: 2026-12-26 20:42:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect, text


revision = "b2d4f6a81c35"
down_revision = "f1b3d5e79a24"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)

    existing_room = bind.execute(
        text(
            """
            SELECT id FROM rooms
            WHERE LOWER(room_number) = 'inc-01'
               OR LOWER(room_name) = 'incubation centre'
            LIMIT 1
            """
        )
    ).fetchone()

    if existing_room is None:
        floor_row = bind.execute(text("SELECT id FROM floors ORDER BY id ASC LIMIT 1")).fetchone()
        floor_id = floor_row[0] if floor_row else None
        bind.execute(
            text(
                """
                INSERT INTO rooms (
                    floor_id, room_number, room_name, room_type, capacity, status,
                    map_x, map_y, map_width, map_height, map_visible
                ) VALUES (
                    :floor_id, 'INC-01', 'Incubation Centre', 'Incubation', 25, 'Active',
                    246, 402, 92, 78, true
                )
                """
            ),
            {"floor_id": floor_id},
        )

    existing_tables = set(insp.get_table_names())
    if "startup_teams" not in existing_tables:
        op.create_table(
            "startup_teams",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("room_id", sa.Integer(), sa.ForeignKey("rooms.id", ondelete="RESTRICT"), nullable=False, index=True),
            sa.Column("team_name", sa.String(length=120), nullable=False),
            sa.Column("location_label", sa.String(length=80), nullable=True),
            sa.Column("members_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("status", sa.String(length=20), nullable=False, server_default="Active"),
            sa.Column("joined_date", sa.Date(), nullable=True),
            sa.Column("updated_by", sa.String(length=120), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            sa.CheckConstraint("members_count >= 0", name="ck_startup_teams_members_nonneg"),
            sa.CheckConstraint(
                "status IN ('Active', 'Graduated', 'Inactive')",
                name="ck_startup_teams_status",
            ),
        )


def downgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)
    if "startup_teams" in set(insp.get_table_names()):
        op.drop_table("startup_teams")
    bind.execute(text("DELETE FROM rooms WHERE LOWER(room_number) = 'inc-01'"))
