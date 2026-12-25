"""add special days

Revision ID: a3f5d81c6e20
Revises: 71b0f4ce82aa
Create Date: 2026-12-25 02:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a3f5d81c6e20'
down_revision: Union[str, Sequence[str], None] = '71b0f4ce82aa'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'special_days',
        sa.Column('day', sa.Date(), nullable=False),
        sa.Column('title', sa.String(length=40), nullable=False),
        sa.Column('message', sa.String(length=500), nullable=False),
        sa.Column('color', sa.String(length=7), nullable=False),
        sa.Column('picture_id', sa.String(length=64), nullable=True),
        sa.ForeignKeyConstraint(['picture_id'], ['pictures.id']),
        sa.PrimaryKeyConstraint('day'),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('special_days')
