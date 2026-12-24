"""add deaths and speed

Revision ID: 8f21e6b4d703
Revises: c4d70b9e1a56
Create Date: 2026-12-25 00:10:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '8f21e6b4d703'
down_revision: Union[str, Sequence[str], None] = 'c4d70b9e1a56'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('raids', sa.Column('deaths', sa.Integer(), nullable=True))
    op.add_column('boss_logs', sa.Column('speed_percent', sa.Float(), nullable=True))
    # The logs already read are read again, to fill the new columns
    op.execute('UPDATE raids SET performances_at = NULL')


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('boss_logs', 'speed_percent')
    op.drop_column('raids', 'deaths')
