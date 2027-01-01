"""Add timetable_apply_batches table and schedules.apply_batch_id FK.

Revision ID: a7c3e9d2b541
Revises: f2a9c4e7b118
Create Date: 2026-12-27 00:55:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


# revision identifiers, used by Alembic.
revision = "a7c3e9d2b541"
down_revision = "f2a9c4e7b118"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)

    if "timetable_apply_batches" not in insp.get_table_names():
        op.create_table(
            "timetable_apply_batches",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("idempotency_key", sa.String(length=64), nullable=False),
            sa.Column("batch_id", sa.Integer(), sa.ForeignKey("batches.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("course_id", sa.Integer(), sa.ForeignKey("courses.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("faculty_id", sa.Integer(), sa.ForeignKey("faculty.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("scenario", sa.String(length=40), nullable=False, server_default="batch_expansion"),
            sa.Column("start_date", sa.Date(), nullable=False),
            sa.Column("end_date", sa.Date(), nullable=False),
            sa.Column("daily_start_time", sa.Time(), nullable=False),
            sa.Column("daily_end_time", sa.Time(), nullable=False),
            sa.Column("sessions_per_week", sa.Integer(), nullable=False),
            sa.Column("hours_per_session", sa.Float(), nullable=False),
            sa.Column("working_days", sa.String(length=32), nullable=False),
            sa.Column("holidays", sa.Text(), nullable=True),
            sa.Column("required_room_type", sa.String(length=100), nullable=True),
            sa.Column("created_schedule_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("status", sa.String(length=20), nullable=False, server_default="Applied"),
            sa.Column("applied_by_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("applied_by_name", sa.String(length=150), nullable=True),
            sa.Column("applied_at", sa.DateTime(), nullable=False, server_default=sa.text("CURRENT_TIMESTAMP")),
            sa.Column("undone_by_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("undone_by_name", sa.String(length=150), nullable=True),
            sa.Column("undone_at", sa.DateTime(), nullable=True),
            sa.UniqueConstraint("idempotency_key", name="uq_timetable_apply_batches_idempotency_key"),
            sa.CheckConstraint("scenario = 'batch_expansion'", name="ck_timetable_apply_batches_scenario"),
            sa.CheckConstraint("status IN ('Applied', 'Undone')", name="ck_timetable_apply_batches_status"),
        )
        op.create_index(
            "ix_timetable_apply_batches_batch_id",
            "timetable_apply_batches",
            ["batch_id"],
        )

    schedule_cols = {c["name"] for c in insp.get_columns("schedules")}
    if "apply_batch_id" not in schedule_cols:
        op.add_column(
            "schedules",
            sa.Column(
                "apply_batch_id",
                sa.Integer(),
                sa.ForeignKey("timetable_apply_batches.id", ondelete="SET NULL"),
                nullable=True,
            ),
        )
        op.create_index(
            "ix_schedules_apply_batch_id",
            "schedules",
            ["apply_batch_id"],
        )


def downgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)

    schedule_cols = {c["name"] for c in insp.get_columns("schedules")}
    if "apply_batch_id" in schedule_cols:
        schedule_indexes = {idx["name"] for idx in insp.get_indexes("schedules")}
        if "ix_schedules_apply_batch_id" in schedule_indexes:
            op.drop_index("ix_schedules_apply_batch_id", table_name="schedules")
        op.drop_column("schedules", "apply_batch_id")

    if "timetable_apply_batches" in insp.get_table_names():
        tbl_indexes = {idx["name"] for idx in insp.get_indexes("timetable_apply_batches")}
        if "ix_timetable_apply_batches_batch_id" in tbl_indexes:
            op.drop_index("ix_timetable_apply_batches_batch_id", table_name="timetable_apply_batches")
        op.drop_table("timetable_apply_batches")
