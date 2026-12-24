"""add performances

Revision ID: c4d70b9e1a56
Revises: 19d3c6fa72e4
Create Date: 2026-12-24 13:40:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c4d70b9e1a56'
down_revision: Union[str, Sequence[str], None] = '19d3c6fa72e4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'performances',
        sa.Column('raid_id', sa.Integer(), nullable=False),
        sa.Column('boss', sa.String(length=60), nullable=False),
        sa.Column('character_id', sa.Integer(), nullable=False),
        sa.Column('role', sa.String(length=20), nullable=False),
        sa.Column('amount', sa.Float(), nullable=False),
        sa.Column('percent', sa.Float(), nullable=True),
        sa.ForeignKeyConstraint(['character_id'], ['characters.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['raid_id'], ['raids.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('raid_id', 'boss', 'character_id'),
    )
    op.create_index(op.f('ix_performances_character_id'), 'performances', ['character_id'], unique=False)
    op.add_column('boss_logs', sa.Column('deaths', sa.Integer(), nullable=True))
    op.add_column('raids', sa.Column('performances_at', sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('raids', 'performances_at')
    op.drop_column('boss_logs', 'deaths')
    op.drop_index(op.f('ix_performances_character_id'), table_name='performances')
    op.drop_table('performances')
