"""Add IoT Innovation Lab (LAB-IoT, capacity 30) and configurable rooms.seats_per_bench column.

Revision ID: e9b4d7a1c305
Revises: c8d2e4f6a102
Create Date: 2026-12-26 21:33:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect, text


revision = "e9b4d7a1c305"
down_revision = "c8d2e4f6a102"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)
    room_cols = {c["name"] for c in insp.get_columns("rooms")}

    if "seats_per_bench" not in room_cols:
        op.add_column(
            "rooms",
            sa.Column("seats_per_bench", sa.Integer(), nullable=False, server_default="5"),
        )
        op.create_check_constraint(
            "ck_rooms_seats_per_bench_pos",
            "rooms",
            "seats_per_bench >= 1",
        )

    existing = bind.execute(
        text(
            """
            SELECT id FROM rooms
            WHERE LOWER(room_number) = 'lab-iot'
               OR LOWER(room_name) = 'iot innovation lab'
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
                    map_x, map_y, map_width, map_height, map_visible, seats_per_bench
                ) VALUES (
                    :floor_id, 'LAB-IoT', 'IoT Innovation Lab', 'IoT Lab', 30, 'Active',
                    560, 330, 122, 75, true, 5
                )
                """
            ),
            {"floor_id": floor_id},
        )


def downgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)
    bind.execute(text("DELETE FROM rooms WHERE LOWER(room_number) = 'lab-iot'"))
    checks = {c["name"] for c in insp.get_check_constraints("rooms")}
    if "ck_rooms_seats_per_bench_pos" in checks:
        op.drop_constraint("ck_rooms_seats_per_bench_pos", "rooms", type_="check")
    room_cols = {c["name"] for c in insp.get_columns("rooms")}
    if "seats_per_bench" in room_cols:
        op.drop_column("rooms", "seats_per_bench")
