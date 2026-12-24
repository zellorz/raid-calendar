"""allow several dates per raid

Revision ID: a94e07c3d1f8
Revises: 7c1e94d0ab35
Create Date: 2026-12-24 02:50:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a94e07c3d1f8'
down_revision: Union[str, Sequence[str], None] = '7c1e94d0ab35'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.drop_constraint('raids_continues_id_key', 'raids', type_='unique')
    op.create_index(op.f('ix_raids_continues_id'), 'raids', ['continues_id'], unique=False)
    op.add_column('raids', sa.Column('is_retired', sa.Boolean(), server_default=sa.false(), nullable=False))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('raids', 'is_retired')
    op.drop_index(op.f('ix_raids_continues_id'), table_name='raids')
    op.create_unique_constraint('raids_continues_id_key', 'raids', ['continues_id'])
