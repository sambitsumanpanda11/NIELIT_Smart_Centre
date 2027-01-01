"""Add VLSI Lab, room workstation spec targets, nullable PC spec columns, and relocate Drone Lab.

Revision ID: f3a8b2c41d90
Revises: d7f3a9c12e84
Create Date: 2026-12-26 14:10:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect, text


revision = "f3a8b2c41d90"
down_revision = "d7f3a9c12e84"
branch_labels = None
depends_on = None


ROOM_TARGET_COLUMNS = [
    ("target_min_cpu_cores", sa.Integer()),
    ("target_min_cpu_boost_ghz", sa.Float()),
    ("target_min_ram_gb", sa.Integer()),
    ("target_min_storage_tb", sa.Float()),
    ("target_storage_type", sa.String(length=30)),
    ("target_gpu_note", sa.String(length=120)),
    ("target_os_note", sa.String(length=120)),
]

EQUIPMENT_SPEC_COLUMNS = [
    ("cpu_model", sa.String(length=120)),
    ("cpu_cores", sa.Integer()),
    ("cpu_boost_ghz", sa.Float()),
    ("ram_gb", sa.Integer()),
    ("storage_tb", sa.Float()),
    ("storage_type", sa.String(length=30)),
    ("gpu_spec", sa.String(length=120)),
    ("os_name", sa.String(length=80)),
]


def _add_columns_if_missing(table_name, cols):
    bind = op.get_bind()
    existing = {c["name"] for c in inspect(bind).get_columns(table_name)}
    for name, col_type in cols:
        if name not in existing:
            op.add_column(table_name, sa.Column(name, col_type, nullable=True))


def _drop_columns_if_present(table_name, cols):
    bind = op.get_bind()
    existing = {c["name"] for c in inspect(bind).get_columns(table_name)}
    for name, _ in cols:
        if name in existing:
            op.drop_column(table_name, name)


def upgrade() -> None:
    # 1. Schema additions (idempotent)
    _add_columns_if_missing("rooms", ROOM_TARGET_COLUMNS)
    _add_columns_if_missing("equipment", EQUIPMENT_SPEC_COLUMNS)

    bind = op.get_bind()

    # 2. Ensure VLSI Lab exists with DB-driven workstation target (idempotent by room_number)
    floor_row = bind.execute(text("SELECT id FROM floors ORDER BY id ASC LIMIT 1")).fetchone()
    floor_id = floor_row[0] if floor_row else None

    vlsi_row = bind.execute(
        text("SELECT id FROM rooms WHERE LOWER(room_number) = 'lab-vlsi' LIMIT 1")
    ).fetchone()

    if vlsi_row is None:
        vlsi_row = bind.execute(
            text(
                """
                INSERT INTO rooms (
                    floor_id, room_number, room_name, room_type, capacity, status,
                    map_x, map_y, map_width, map_height, map_visible,
                    target_min_cpu_cores, target_min_cpu_boost_ghz, target_min_ram_gb,
                    target_min_storage_tb, target_storage_type, target_gpu_note, target_os_note
                ) VALUES (
                    :floor_id, 'LAB-VLSI', 'VLSI Lab', 'Computer Lab', 30, 'Active',
                    560, 422, 122, 78, true,
                    8, 5.0, 64,
                    2.0, 'NVMe SSD', 'Integrated or entry-level GPU',
                    'Linux (AlmaLinux or Rocky - verify EDA tool support)'
                )
                RETURNING id
                """
            ),
            {"floor_id": floor_id},
        ).fetchone()
    else:
        bind.execute(
            text(
                """
                UPDATE rooms
                SET target_min_cpu_cores = COALESCE(target_min_cpu_cores, 8),
                    target_min_cpu_boost_ghz = COALESCE(target_min_cpu_boost_ghz, 5.0),
                    target_min_ram_gb = COALESCE(target_min_ram_gb, 64),
                    target_min_storage_tb = COALESCE(target_min_storage_tb, 2.0),
                    target_storage_type = COALESCE(target_storage_type, 'NVMe SSD'),
                    target_gpu_note = COALESCE(target_gpu_note, 'Integrated or entry-level GPU'),
                    target_os_note = COALESCE(target_os_note, 'Linux (AlmaLinux or Rocky - verify EDA tool support)')
                WHERE id = :room_id
                """
            ),
            {"room_id": vlsi_row[0]},
        )

    vlsi_room_id = vlsi_row[0]

    # 3. Seed 30 student workstations + 1 instructor workstation with NULL actual hardware specs
    #    (shown as "Not recorded" / "Unknown" until physically audited).
    for i in range(1, 31):
        code = f"VLSI-PC-{i:02d}"
        exists = bind.execute(
            text("SELECT id FROM equipment WHERE asset_code = :code LIMIT 1"),
            {"code": code},
        ).fetchone()
        if exists is None:
            bind.execute(
                text(
                    """
                    INSERT INTO equipment (asset_code, equipment_name, category, room_id, status, equipment_role)
                    VALUES (:code, :name, 'Computer', :room_id, 'Active', 'WORKSTATION')
                    """
                ),
                {"code": code, "name": f"VLSI Workstation {i:02d}", "room_id": vlsi_room_id},
            )

    master_exists = bind.execute(
        text("SELECT id FROM equipment WHERE asset_code = 'VLSI-MASTER-01' LIMIT 1")
    ).fetchone()
    if master_exists is None:
        bind.execute(
            text(
                """
                INSERT INTO equipment (asset_code, equipment_name, category, room_id, status, equipment_role)
                VALUES ('VLSI-MASTER-01', 'VLSI Instructor Workstation', 'Computer', :room_id, 'Active', 'MASTER')
                """
            ),
            {"room_id": vlsi_room_id},
        )

    # 4. Move Drone Lab off the LAB-VLSI slot:
    #    Old: (650, 450, 120, 80) -> New: (336, 492, 112, 52)
    bind.execute(
        text(
            """
            UPDATE rooms
            SET map_x = 336, map_y = 492, map_width = 112, map_height = 52
            WHERE LOWER(room_number) = 'lab' AND LOWER(room_name) LIKE '%drone%'
            """
        )
    )


def downgrade() -> None:
    bind = op.get_bind()
    bind.execute(
        text(
            """
            UPDATE rooms
            SET map_x = 650, map_y = 450, map_width = 120, map_height = 80
            WHERE LOWER(room_number) = 'lab' AND LOWER(room_name) LIKE '%drone%'
            """
        )
    )
    bind.execute(
        text(
            "DELETE FROM equipment WHERE asset_code = 'VLSI-MASTER-01' OR asset_code LIKE 'VLSI-PC-%'"
        )
    )
    bind.execute(text("DELETE FROM rooms WHERE LOWER(room_number) = 'lab-vlsi'"))
    _drop_columns_if_present("equipment", EQUIPMENT_SPEC_COLUMNS)
    _drop_columns_if_present("rooms", ROOM_TARGET_COLUMNS)
