"""add item details

Revision ID: e7b0c94d1f36
Revises: d61f3a8b2c57
Create Date: 2027-01-01 22:30:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'e7b0c94d1f36'
down_revision: Union[str, Sequence[str], None] = 'd61f3a8b2c57'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        'game_items',
        sa.Column('details', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('game_items', 'details')
