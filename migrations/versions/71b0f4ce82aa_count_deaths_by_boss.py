"""count deaths by boss

Revision ID: 71b0f4ce82aa
Revises: 2ce9a07d58f4
Create Date: 2026-12-25 01:20:00

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = '71b0f4ce82aa'
down_revision: Union[str, Sequence[str], None] = '2ce9a07d58f4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # The deaths of a boss were only the ones of its kill. The logs are read again to add the wipes
    op.execute('UPDATE boss_logs SET deaths = NULL')
    op.execute('UPDATE raids SET performances_at = NULL')


def downgrade() -> None:
    """Downgrade schema."""
