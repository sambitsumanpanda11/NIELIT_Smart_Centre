"""Add Seminar Hall (AUD-G10) room (capacity 120) and room_events table.

Revision ID: d4f6a8b2c190
Revises: b2d4f6a81c35
Create Date: 2026-12-26 20:59:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect, text


revision = "d4f6a8b2c190"
down_revision = "b2d4f6a81c35"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)

    existing_room = bind.execute(
        text(
            """
            SELECT id FROM rooms
            WHERE LOWER(room_number) = 'aud-g10'
               OR LOWER(room_name) = 'seminar hall'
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
                    :floor_id, 'AUD-G10', 'Seminar Hall', 'Seminar Hall', 120, 'Active',
                    104, 330, 122, 75, true
                )
                """
            ),
            {"floor_id": floor_id},
        )

    if "room_events" not in set(insp.get_table_names()):
        op.create_table(
            "room_events",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("room_id", sa.Integer(), sa.ForeignKey("rooms.id", ondelete="RESTRICT"), nullable=False, index=True),
            sa.Column("title", sa.String(length=160), nullable=False),
            sa.Column("organiser", sa.String(length=120), nullable=False),
            sa.Column("event_date", sa.Date(), nullable=False, index=True),
            sa.Column("start_time", sa.Time(), nullable=False),
            sa.Column("end_time", sa.Time(), nullable=False),
            sa.Column("expected_attendees", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("status", sa.String(length=20), nullable=False, server_default="Scheduled"),
            sa.Column("created_by", sa.String(length=120), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            sa.CheckConstraint("end_time > start_time", name="ck_room_events_time_order"),
            sa.CheckConstraint("expected_attendees >= 0", name="ck_room_events_attendees_nonneg"),
            sa.CheckConstraint(
                "status IN ('Scheduled', 'Completed', 'Cancelled')",
                name="ck_room_events_status",
            ),
        )


def downgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)
    if "room_events" in set(insp.get_table_names()):
        op.drop_table("room_events")
    bind.execute(text("DELETE FROM rooms WHERE LOWER(room_number) = 'aud-g10'"))
