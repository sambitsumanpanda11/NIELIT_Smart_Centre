"""Add Drone Lab benches, parts inventory, individual LiPo battery tracking, and transaction history.

Revision ID: a4c7e9b21f05
Revises: f3a8b2c41d90
Create Date: 2026-12-26 14:22:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect, text


revision = "a4c7e9b21f05"
down_revision = "f3a8b2c41d90"
branch_labels = None
depends_on = None


DRONE_PART_CATALOG = [
    ("DRONE-PART-01", "Quadcopter Frame", "Frame", False),
    ("DRONE-PART-02", "BLDC Motor Set", "BLDC Motor", False),
    ("DRONE-PART-03", "Electronic Speed Controller (ESC)", "ESC", False),
    ("DRONE-PART-04", "Flight Controller", "Flight Controller", False),
    ("DRONE-PART-05", "Propellers", "Propellers", False),
    ("DRONE-PART-06", "Power Distribution Board (PDB)", "Power Distribution Board", False),
    ("DRONE-PART-07", "LiPo Battery", "LiPo Battery", True),
    ("DRONE-PART-08", "LiPo Balance Charger", "Charger", False),
    ("DRONE-PART-09", "GPS Module", "GPS Module", False),
    ("DRONE-PART-10", "RC Transmitter", "RC Transmitter", False),
    ("DRONE-PART-11", "RC Receiver", "RC Receiver", False),
    ("DRONE-PART-12", "Telemetry Module", "Telemetry Module", False),
    ("DRONE-PART-13", "FPV Camera", "FPV Camera", False),
]


def upgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)
    existing_tables = set(insp.get_table_names())

    # 1. Configurable flight cage flag on rooms (default FALSE)
    room_cols = {c["name"] for c in insp.get_columns("rooms")}
    if "has_flight_cage" not in room_cols:
        op.add_column(
            "rooms",
            sa.Column("has_flight_cage", sa.Boolean(), nullable=False, server_default="false"),
        )

    # 2. lab_benches
    if "lab_benches" not in existing_tables:
        op.create_table(
            "lab_benches",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("room_id", sa.Integer(), sa.ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("bench_code", sa.String(length=40), nullable=False, unique=True),
            sa.Column("bench_name", sa.String(length=100), nullable=False),
            sa.Column("bench_role", sa.String(length=20), nullable=False, server_default="TEAM"),
            sa.Column("seat_capacity", sa.Integer(), nullable=False, server_default="5"),
            sa.Column("pos_x", sa.Float(), nullable=False, server_default="0"),
            sa.Column("pos_z", sa.Float(), nullable=False, server_default="0"),
            sa.Column("rotation_deg", sa.Float(), nullable=False, server_default="0"),
            sa.Column("has_soldering_station", sa.Boolean(), nullable=False, server_default="true"),
            sa.Column("has_multimeter", sa.Boolean(), nullable=False, server_default="true"),
            sa.Column("has_toolkit", sa.Boolean(), nullable=False, server_default="true"),
            sa.Column("has_esd_mat", sa.Boolean(), nullable=False, server_default="true"),
            sa.Column("has_drone_stand", sa.Boolean(), nullable=False, server_default="true"),
            sa.Column("props_removed_session_date", sa.Date(), nullable=True),
            sa.Column("props_removed_verified_at", sa.DateTime(), nullable=True),
            sa.Column("props_removed_verified_by", sa.String(length=120), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
        )

    # 3. drone_parts (NO assigned_bench_id; bench holdings derived from transaction history)
    if "drone_parts" not in existing_tables:
        op.create_table(
            "drone_parts",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("room_id", sa.Integer(), sa.ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("part_code", sa.String(length=50), nullable=False, unique=True),
            sa.Column("name", sa.String(length=120), nullable=False),
            sa.Column("category", sa.String(length=60), nullable=False),
            sa.Column("is_lipo_battery", sa.Boolean(), nullable=False, server_default="false"),
            sa.Column("total_qty", sa.Integer(), nullable=True),
            sa.Column("available_qty", sa.Integer(), nullable=True),
            sa.Column("issued_qty", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("faulty_qty", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            sa.CheckConstraint("available_qty IS NULL OR available_qty >= 0", name="ck_drone_parts_avail_nonneg"),
            sa.CheckConstraint("issued_qty >= 0", name="ck_drone_parts_issued_nonneg"),
            sa.CheckConstraint("faulty_qty >= 0", name="ck_drone_parts_faulty_nonneg"),
            sa.CheckConstraint("total_qty IS NULL OR total_qty >= 0", name="ck_drone_parts_total_nonneg"),
            sa.CheckConstraint(
                "total_qty IS NULL OR (available_qty IS NOT NULL AND total_qty = available_qty + issued_qty + faulty_qty)",
                name="ck_drone_parts_total_balance",
            ),
        )

    # 4. lipo_batteries (individual battery tracking)
    if "lipo_batteries" not in existing_tables:
        op.create_table(
            "lipo_batteries",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("part_id", sa.Integer(), sa.ForeignKey("drone_parts.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("battery_code", sa.String(length=50), nullable=False, unique=True),
            sa.Column("status", sa.String(length=20), nullable=False, server_default="stored"),
            sa.Column("bench_id", sa.Integer(), sa.ForeignKey("lab_benches.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("note", sa.String(length=240), nullable=True),
            sa.Column("updated_by", sa.String(length=120), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            sa.CheckConstraint(
                "status IN ('stored', 'charging', 'in_use', 'damaged')",
                name="ck_lipo_batteries_status",
            ),
        )

    # 5. drone_part_transactions
    if "drone_part_transactions" not in existing_tables:
        op.create_table(
            "drone_part_transactions",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("part_id", sa.Integer(), sa.ForeignKey("drone_parts.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("bench_id", sa.Integer(), sa.ForeignKey("lab_benches.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("battery_id", sa.Integer(), sa.ForeignKey("lipo_batteries.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("action", sa.String(length=30), nullable=False),
            sa.Column("source", sa.String(length=20), nullable=True),
            sa.Column("quantity", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("note", sa.String(length=240), nullable=True),
            sa.Column("performed_by", sa.String(length=120), nullable=False),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )

    # 6. Reuse existing Drone Lab record (lookup dynamically by name/type, never hard-coded ID)
    drone_row = bind.execute(
        text("SELECT id FROM rooms WHERE LOWER(room_name) LIKE '%drone%' ORDER BY id ASC LIMIT 1")
    ).fetchone()
    if drone_row is None:
        return

    drone_room_id = drone_row[0]

    # Seed 10 team benches (5 seats each = 50 capacity) + 1 instructor bench
    # No PCs are seeded into `equipment` (shown as "Not recorded" until staff add them).
    cols = 5
    step_x = 2.65
    start_x = 3.2
    for idx in range(10):
        bench_code = f"DRONE-B{idx + 1:02d}"
        exists = bind.execute(
            text("SELECT id FROM lab_benches WHERE bench_code = :code LIMIT 1"),
            {"code": bench_code},
        ).fetchone()
        if exists is not None:
            continue
        row = idx // cols  # 0 = front (+Z), 1 = back (-Z)
        col = idx % cols   # 0 = right, 4 = left
        pos_x = round(start_x - col * step_x, 3)
        pos_z = 2.1 if row == 0 else -2.1
        rot_deg = 0.0 if row == 0 else 180.0
        bind.execute(
            text(
                """
                INSERT INTO lab_benches (
                    room_id, bench_code, bench_name, bench_role, seat_capacity,
                    pos_x, pos_z, rotation_deg,
                    has_soldering_station, has_multimeter, has_toolkit, has_esd_mat, has_drone_stand
                ) VALUES (
                    :room_id, :code, :name, 'TEAM', 5,
                    :x, :z, :rot,
                    true, true, true, true, true
                )
                """
            ),
            {
                "room_id": drone_room_id,
                "code": bench_code,
                "name": f"Team Bench {idx + 1:02d}",
                "x": pos_x,
                "z": pos_z,
                "rot": rot_deg,
            },
        )

    inst_exists = bind.execute(
        text("SELECT id FROM lab_benches WHERE bench_code = 'DRONE-INST-01' LIMIT 1")
    ).fetchone()
    if inst_exists is None:
        bind.execute(
            text(
                """
                INSERT INTO lab_benches (
                    room_id, bench_code, bench_name, bench_role, seat_capacity,
                    pos_x, pos_z, rotation_deg,
                    has_soldering_station, has_multimeter, has_toolkit, has_esd_mat, has_drone_stand
                ) VALUES (
                    :room_id, 'DRONE-INST-01', 'Instructor Bench', 'INSTRUCTOR', 0,
                    6.4, 0.0, 90.0,
                    true, true, true, true, true
                )
                """
            ),
            {"room_id": drone_room_id},
        )

    # Seed 13 drone part categories with NULL stock quantities ("Not recorded" until entered)
    for code, name, category, is_lipo in DRONE_PART_CATALOG:
        exists = bind.execute(
            text("SELECT id FROM drone_parts WHERE part_code = :code LIMIT 1"),
            {"code": code},
        ).fetchone()
        if exists is None:
            bind.execute(
                text(
                    """
                    INSERT INTO drone_parts (
                        room_id, part_code, name, category, is_lipo_battery,
                        total_qty, available_qty, issued_qty, faulty_qty
                    ) VALUES (
                        :room_id, :code, :name, :category, :is_lipo,
                        NULL, NULL, 0, 0
                    )
                    """
                ),
                {
                    "room_id": drone_room_id,
                    "code": code,
                    "name": name,
                    "category": category,
                    "is_lipo": is_lipo,
                },
            )


def downgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)
    existing_tables = set(insp.get_table_names())
    for tbl in ("drone_part_transactions", "lipo_batteries", "drone_parts", "lab_benches"):
        if tbl in existing_tables:
            op.drop_table(tbl)
    room_cols = {c["name"] for c in insp.get_columns("rooms")}
    if "has_flight_cage" in room_cols:
        op.drop_column("rooms", "has_flight_cage")
