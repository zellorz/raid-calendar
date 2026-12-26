"""add seen logs

Revision ID: 7a1c4be2d903
Revises: 5d7e3a90bc14
Create Date: 2026-12-26 23:10:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = '7a1c4be2d903'
down_revision: Union[str, Sequence[str], None] = '5d7e3a90bc14'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'seen_logs',
        sa.Column('report', sa.String(length=40), nullable=False),
        sa.Column('instance', sa.String(length=20), nullable=False),
        sa.Column('first_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('last_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('data', postgresql.JSONB(), nullable=False),
        sa.Column('is_ours', sa.Boolean(), nullable=True),
        sa.Column('applied', sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint('report', 'instance'),
    )
    op.create_index(op.f('ix_seen_logs_last_at'), 'seen_logs', ['last_at'])
    op.add_column(
        'raids', sa.Column('is_live', sa.Boolean(), server_default=sa.text('false'), nullable=False)
    )
    # Look again at every character, to fill the timeline from the first moment
    op.execute('UPDATE characters SET logs_checked_at = NULL')


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('raids', 'is_live')
    op.drop_index(op.f('ix_seen_logs_last_at'), table_name='seen_logs')
    op.drop_table('seen_logs')
