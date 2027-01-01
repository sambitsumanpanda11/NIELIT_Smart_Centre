"""add equipment roles and lab master PCs

Revision ID: d7f3a9c12e84
Revises: ca1ed3f206f7
Create Date: 2026-12-24
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d7f3a9c12e84"
down_revision: Union[str, Sequence[str], None] = "ca1ed3f206f7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # PostgreSQL-side validation works in both online and offline modes.
    op.execute("""
        DO $$
        DECLARE
            room_code TEXT;
            asset_code_value TEXT;
            room_count INTEGER;
            asset_count INTEGER;
        BEGIN
            FOR room_code IN
                SELECT code
                FROM (VALUES ('LAB-1'), ('LAB-2'), ('LAB-3')) AS labs(code)
            LOOP
                SELECT COUNT(*)
                INTO room_count
                FROM rooms
                WHERE UPPER(room_number) = UPPER(room_code);

                IF room_count <> 1 THEN
                    RAISE EXCEPTION
                        'Expected exactly one room for %, found %',
                        room_code, room_count;
                END IF;
            END LOOP;

            FOR asset_code_value IN
                SELECT code
                FROM (
                    VALUES
                        ('LAB1-MASTER-PC'),
                        ('LAB2-MASTER-PC'),
                        ('AILAB-MASTER-PC')
                ) AS assets(code)
            LOOP
                SELECT COUNT(*)
                INTO asset_count
                FROM equipment
                WHERE UPPER(asset_code) = UPPER(asset_code_value);

                IF asset_count <> 0 THEN
                    RAISE EXCEPTION
                        'Master asset code already exists: %',
                        asset_code_value;
                END IF;
            END LOOP;
        END $$;
    """)

    # Existing equipment safely defaults to WORKSTATION.
    op.add_column(
        "equipment",
        sa.Column(
            "equipment_role",
            sa.String(length=20),
            nullable=False,
            server_default="WORKSTATION",
        ),
    )

    op.create_check_constraint(
        "ck_equipment_equipment_role",
        "equipment",
        "equipment_role IN ('WORKSTATION', 'MASTER')",
    )

    # Insert the three Master PCs by joining their confirmed room codes.
    op.execute("""
        INSERT INTO equipment (
            asset_code,
            equipment_name,
            category,
            room_id,
            status,
            equipment_role,
            created_at
        )
        SELECT
            master.asset_code,
            master.equipment_name,
            'Computer',
            rooms.id,
            'Active',
            'MASTER',
            CURRENT_TIMESTAMP
        FROM (
            VALUES
                (
                    'LAB1-MASTER-PC',
                    'Master PC - Computer Lab 1',
                    'LAB-1'
                ),
                (
                    'LAB2-MASTER-PC',
                    'Master PC - Computer Lab 2',
                    'LAB-2'
                ),
                (
                    'AILAB-MASTER-PC',
                    'Master PC - AI and Data Lab',
                    'LAB-3'
                )
        ) AS master(asset_code, equipment_name, room_code)
        JOIN rooms
          ON UPPER(rooms.room_number) = UPPER(master.room_code);
    """)


def downgrade() -> None:
    # Never delete a Master PC that has occupancy history.
    op.execute("""
        DO $$
        DECLARE
            referenced_count INTEGER;
        BEGIN
            SELECT COUNT(*)
            INTO referenced_count
            FROM pc_occupancy_sessions AS sessions
            JOIN equipment
              ON equipment.id = sessions.equipment_id
            WHERE equipment.asset_code IN (
                'LAB1-MASTER-PC',
                'LAB2-MASTER-PC',
                'AILAB-MASTER-PC'
            );

            IF referenced_count > 0 THEN
                RAISE EXCEPTION
                    'Cannot downgrade: occupancy history references a Master PC.';
            END IF;
        END $$;
    """)

    op.execute("""
        DELETE FROM equipment
        WHERE asset_code IN (
            'LAB1-MASTER-PC',
            'LAB2-MASTER-PC',
            'AILAB-MASTER-PC'
        )
          AND equipment_role = 'MASTER';
    """)

    op.drop_constraint(
        "ck_equipment_equipment_role",
        "equipment",
        type_="check",
    )

    op.drop_column("equipment", "equipment_role")
