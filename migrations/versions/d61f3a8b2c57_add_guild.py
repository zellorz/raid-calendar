"""add guild

Revision ID: d61f3a8b2c57
Revises: b3d85e0f7a24
Create Date: 2026-12-30 15:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'd61f3a8b2c57'
down_revision: Union[str, Sequence[str], None] = 'b3d85e0f7a24'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'guilds',
        sa.Column('slug', sa.String(length=80), nullable=False),
        sa.Column('name', sa.String(length=60), nullable=False),
        sa.Column('founded_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('colors', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('emblem_id', sa.String(length=64), nullable=True),
        sa.Column('first_read_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('read_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['emblem_id'], ['pictures.id']),
        sa.PrimaryKeyConstraint('slug'),
    )
    op.add_column('characters', sa.Column('blizzard_id', sa.BigInteger(), nullable=True))
    op.create_unique_constraint('characters_blizzard_id_key', 'characters', ['blizzard_id'])
    op.add_column(
        'characters',
        sa.Column('in_guild', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    )
    op.add_column('characters', sa.Column('level', sa.Integer(), nullable=True))
    op.alter_column('characters', 'player_id', nullable=True)
    op.alter_column('signups', 'player_id', nullable=True)
    op.create_index(
        'uq_signups_without_player',
        'signups',
        ['raid_id', 'character_id'],
        unique=True,
        postgresql_where=sa.text('player_id IS NULL'),
    )


def downgrade() -> None:
    """Downgrade schema. Whoever has no player goes away."""
    op.execute('DELETE FROM signups WHERE player_id IS NULL')
    op.execute('DELETE FROM characters WHERE player_id IS NULL')
    op.drop_index('uq_signups_without_player', table_name='signups')
    op.alter_column('signups', 'player_id', nullable=False)
    op.alter_column('characters', 'player_id', nullable=False)
    op.drop_column('characters', 'level')
    op.drop_column('characters', 'in_guild')
    op.drop_constraint('characters_blizzard_id_key', 'characters')
    op.drop_column('characters', 'blizzard_id')
    op.drop_table('guilds')
