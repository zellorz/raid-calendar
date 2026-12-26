"""add logged kills

Revision ID: 5d7e3a90bc14
Revises: e94b17c2d5f8
Create Date: 2026-12-26 04:10:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = '5d7e3a90bc14'
down_revision: Union[str, Sequence[str], None] = 'e94b17c2d5f8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # The first try, that read whole logs of other people. Nothing in it is lost: it comes again
    op.drop_table('outside_performances')
    op.drop_table('outside_logs')
    op.create_table(
        'logged_kills',
        sa.Column('character_id', sa.Integer(), nullable=False),
        sa.Column('report', sa.String(length=40), nullable=False),
        sa.Column('fight_id', sa.Integer(), nullable=False),
        sa.Column('instance', sa.String(length=20), nullable=False),
        sa.Column('boss', sa.String(length=60), nullable=False),
        sa.Column('killed_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('role', sa.String(length=20), nullable=False),
        sa.Column('amount', sa.Float(), nullable=False),
        sa.Column('percent', sa.Float(), nullable=True),
        sa.ForeignKeyConstraint(['character_id'], ['characters.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('character_id', 'report', 'fight_id'),
    )
    op.add_column('characters', sa.Column('history_at', sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('characters', 'history_at')
    op.drop_table('logged_kills')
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
