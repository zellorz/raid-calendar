"""add fight of each pull

Revision ID: 19d3c6fa72e4
Revises: e5b81f2a6c40
Create Date: 2026-12-24 03:45:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '19d3c6fa72e4'
down_revision: Union[str, Sequence[str], None] = 'e5b81f2a6c40'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('boss_pulls', sa.Column('fight_id', sa.Integer(), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('boss_pulls', 'fight_id')
