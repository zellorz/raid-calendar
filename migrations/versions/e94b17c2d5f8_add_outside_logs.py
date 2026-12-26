"""add outside logs

Revision ID: e94b17c2d5f8
Revises: a3f5d81c6e20
Create Date: 2026-12-26 03:30:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'e94b17c2d5f8'
down_revision: Union[str, Sequence[str], None] = 'a3f5d81c6e20'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'outside_logs',
        sa.Column('code', sa.String(length=40), nullable=False),
        sa.Column('kills', postgresql.JSONB(), nullable=False),
        sa.Column('last_kill_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('read_at', sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint('code'),
    )
    op.create_table(
        'outside_performances',
        sa.Column('character_id', sa.Integer(), nullable=False),
        sa.Column('week', sa.Date(), nullable=False),
        sa.Column('boss', sa.String(length=60), nullable=False),
        sa.Column('instance', sa.String(length=20), nullable=False),
        sa.Column('role', sa.String(length=20), nullable=False),
        sa.Column('killed_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('report', sa.String(length=40), nullable=False),
        sa.Column('fight_id', sa.Integer(), nullable=False),
        sa.Column('amount', sa.Float(), nullable=False),
        sa.Column('percent', sa.Float(), nullable=True),
        sa.ForeignKeyConstraint(['character_id'], ['characters.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('character_id', 'week', 'boss'),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('outside_performances')
    op.drop_table('outside_logs')
