"""add room digital twin map placement

Revision ID: 30acb3b433b8
Revises: b7a4e2c91d63
Create Date: 2026-12-21

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "30acb3b433b8"
down_revision: Union[str, Sequence[str], None] = "b7a4e2c91d63"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add digital twin map placement fields to rooms."""

    op.add_column(
        "rooms",
        sa.Column("map_x", sa.Integer(), nullable=True)
    )

    op.add_column(
        "rooms",
        sa.Column("map_y", sa.Integer(), nullable=True)
    )

    op.add_column(
        "rooms",
        sa.Column("map_width", sa.Integer(), nullable=True)
    )

    op.add_column(
        "rooms",
        sa.Column("map_height", sa.Integer(), nullable=True)
    )

    op.add_column(
        "rooms",
        sa.Column(
            "map_visible",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true()
        )
    )


def downgrade() -> None:
    """Remove digital twin map placement fields."""

    op.drop_column("rooms", "map_visible")
    op.drop_column("rooms", "map_height")
    op.drop_column("rooms", "map_width")
    op.drop_column("rooms", "map_y")
    op.drop_column("rooms", "map_x")
