"""Add Staff Lounge (STAFF-LOUNGE) room record with capacity 20 at existing 2D map coordinates.

Revision ID: e7a9c3b15d42
Revises: c5e8a1d72b90
Create Date: 2026-12-26 20:30:00.000000
"""

from alembic import op
from sqlalchemy import text


revision = "e7a9c3b15d42"
down_revision = "c5e8a1d72b90"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    existing = bind.execute(
        text(
            """
            SELECT id FROM rooms
            WHERE LOWER(room_number) IN ('staff-lounge', 'stf-01')
               OR LOWER(room_name) = 'staff lounge'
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
                :floor_id, 'STAFF-LOUNGE', 'Staff Lounge', 'Lounge', 20, 'Active',
                446, 402, 92, 78, true
            )
            """
        ),
        {"floor_id": floor_id},
    )


def downgrade() -> None:
    bind = op.get_bind()
    bind.execute(text("DELETE FROM rooms WHERE LOWER(room_number) = 'staff-lounge'"))
