"""Add Main Lobby (LOBBY) room record with capacity 0 at existing 2D map coordinates.

Revision ID: f1b3d5e79a24
Revises: e7a9c3b15d42
Create Date: 2026-12-26 20:36:00.000000
"""

from alembic import op
from sqlalchemy import text


revision = "f1b3d5e79a24"
down_revision = "e7a9c3b15d42"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    # Allow capacity = 0 for passage areas like Main Lobby (was > 0 in chk_room_capacity).
    op.execute(text("ALTER TABLE rooms DROP CONSTRAINT IF EXISTS chk_room_capacity"))
    op.execute(text("ALTER TABLE rooms ADD CONSTRAINT chk_room_capacity CHECK (capacity >= 0)"))

    existing = bind.execute(
        text(
            """
            SELECT id FROM rooms
            WHERE LOWER(room_number) IN ('lobby', 'lob-01')
               OR LOWER(room_name) = 'main lobby'
            LIMIT 1
            """
        )
    ).fetchone()
    if existing is not None:
        return

    floor_row = bind.execute(text("SELECT id FROM floors ORDER BY id ASC LIMIT 1")).fetchone()
    floor_id = floor_row[0] if floor_row else None

    bind.execute(
        text(
            """
            INSERT INTO rooms (
                floor_id, room_number, room_name, room_type, capacity, status,
                map_x, map_y, map_width, map_height, map_visible
            ) VALUES (
                :floor_id, 'LOBBY', 'Main Lobby', 'Lobby', 0, 'Active',
                348, 416, 88, 64, true
            )
            """
        ),
        {"floor_id": floor_id},
    )


def downgrade() -> None:
    bind = op.get_bind()
    bind.execute(text("DELETE FROM rooms WHERE LOWER(room_number) = 'lobby'"))
