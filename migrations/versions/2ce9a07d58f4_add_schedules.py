"""add schedules

Revision ID: 2ce9a07d58f4
Revises: 8f21e6b4d703
Create Date: 2026-12-25 00:40:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = '2ce9a07d58f4'
down_revision: Union[str, Sequence[str], None] = '8f21e6b4d703'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'schedules',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('player_id', sa.Integer(), nullable=False),
        sa.Column('week', sa.Date(), nullable=True),
        sa.Column('hours', postgresql.ARRAY(sa.Integer()), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['player_id'], ['players.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('player_id', 'week', postgresql_nulls_not_distinct=True),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('schedules')
