"""add main character

Revision ID: b3d85e0f7a24
Revises: 9e4f27a6c1b8
Create Date: 2026-12-27 01:45:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b3d85e0f7a24'
down_revision: Union[str, Sequence[str], None] = '9e4f27a6c1b8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        'characters',
        sa.Column('is_main', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('characters', 'is_main')
