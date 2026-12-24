"""add discord channels

Revision ID: 7c1e94d0ab35
Revises: b272d60282e7
Create Date: 2026-12-24 01:55:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '7c1e94d0ab35'
down_revision: Union[str, Sequence[str], None] = 'b272d60282e7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('raids', sa.Column('discord_channel_id', sa.String(length=22), nullable=True))
    # The events that exist are all in one shared channel: each raid gets a new one in its own
    op.execute("UPDATE raids SET discord_event_id = NULL, discord_details = NULL")
    op.execute("DELETE FROM discord_signups")


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('raids', 'discord_channel_id')
