"""close raids for good

Revision ID: e5b81f2a6c40
Revises: a94e07c3d1f8
Create Date: 2026-12-24 03:10:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e5b81f2a6c40'
down_revision: Union[str, Sequence[str], None] = 'a94e07c3d1f8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('raids', sa.Column('was_logged', sa.Boolean(), server_default=sa.false(), nullable=False))
    op.add_column('raids', sa.Column('is_finished', sa.Boolean(), server_default=sa.false(), nullable=False))
    op.add_column('raid_looks', sa.Column('taken_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    op.execute(
        "UPDATE raids SET was_logged = true WHERE log_url IS NOT NULL"
        " OR id IN (SELECT raid_id FROM boss_pulls)"
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('raid_looks', 'taken_at')
    op.drop_column('raids', 'is_finished')
    op.drop_column('raids', 'was_logged')
