"""add raid creator

Revision ID: 5d1f0a7c92be
Revises: 0cb1ca2f36e3
Create Date: 2026-12-23 16:40:12.318204

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '5d1f0a7c92be'
down_revision: Union[str, Sequence[str], None] = '0cb1ca2f36e3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('raids', sa.Column('created_by_id', sa.Integer(), nullable=True))
    op.create_index(op.f('ix_raids_created_by_id'), 'raids', ['created_by_id'], unique=False)
    op.create_foreign_key(
        op.f('raids_created_by_id_fkey'), 'raids', 'players', ['created_by_id'], ['id'], ondelete='SET NULL'
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint(op.f('raids_created_by_id_fkey'), 'raids', type_='foreignkey')
    op.drop_index(op.f('ix_raids_created_by_id'), table_name='raids')
    op.drop_column('raids', 'created_by_id')
