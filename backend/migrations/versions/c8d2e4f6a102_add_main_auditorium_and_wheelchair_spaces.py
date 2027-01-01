"""Add Main Auditorium (AUD-CTR, capacity 150) and configurable rooms.wheelchair_spaces column.

Revision ID: c8d2e4f6a102
Revises: d4f6a8b2c190
Create Date: 2026-12-26 21:21:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect, text


revision = "c8d2e4f6a102"
down_revision = "d4f6a8b2c190"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)
    room_cols = {c["name"] for c in insp.get_columns("rooms")}

    if "wheelchair_spaces" not in room_cols:
        op.add_column(
            "rooms",
            sa.Column("wheelchair_spaces", sa.Integer(), nullable=False, server_default="0"),
        )
        op.create_check_constraint(
            "ck_rooms_wheelchair_nonneg",
            "rooms",
            "wheelchair_spaces >= 0",
        )

    existing = bind.execute(
        text(
            """
            SELECT id FROM rooms
            WHERE LOWER(room_number) = 'aud-ctr'
               OR LOWER(room_name) = 'main auditorium'
            LIMIT 1
            """
        )
    ).fetchone()

    if existing is None:
        floor_row = bind.execute(text("SELECT id FROM floors ORDER BY id ASC LIMIT 1")).fetchone()
        floor_id = floor_row[0] if floor_row else None
        bind.execute(
            text(
                """
                INSERT INTO rooms (
                    floor_id, room_number, room_name, room_type, capacity, status,
                    map_x, map_y, map_width, map_height, map_visible, wheelchair_spaces
                ) VALUES (
                    :floor_id, 'AUD-CTR', 'Main Auditorium', 'Auditorium', 150, 'Active',
                    330, 115, 124, 86, true, 0
                )
                """
            ),
            {"floor_id": floor_id},
        )


def downgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)
    bind.execute(text("DELETE FROM rooms WHERE LOWER(room_number) = 'aud-ctr'"))
    checks = {c["name"] for c in insp.get_check_constraints("rooms")}
    if "ck_rooms_wheelchair_nonneg" in checks:
        op.drop_constraint("ck_rooms_wheelchair_nonneg", "rooms", type_="check")
    room_cols = {c["name"] for c in insp.get_columns("rooms")}
    if "wheelchair_spaces" in room_cols:
        op.drop_column("rooms", "wheelchair_spaces")
