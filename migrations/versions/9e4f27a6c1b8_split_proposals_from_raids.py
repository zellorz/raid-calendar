"""split proposals from raids

Revision ID: 9e4f27a6c1b8
Revises: 7a1c4be2d903
Create Date: 2026-12-27 01:20:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = '9e4f27a6c1b8'
down_revision: Union[str, Sequence[str], None] = '7a1c4be2d903'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None



def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        'raids', sa.Column('was_found', sa.Boolean(), server_default=sa.text('false'), nullable=False)
    )
    op.add_column('raids', sa.Column('proposal', postgresql.JSONB(), nullable=True))
    op.add_column('signups', sa.Column('spec', sa.String(length=20), nullable=True))
    op.add_column('guests', sa.Column('spec', sa.String(length=20), nullable=True))
    for table, column in (
        ('signups', 'created_at'), ('guests', 'created_at'), ('discord_signups', 'entered_at')
    ):
        op.add_column(
            table, sa.Column(column, sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False)
        )
    op.create_table(
        'log_owners',
        sa.Column('report', sa.String(length=40), nullable=False),
        sa.Column('name', sa.String(length=80), nullable=True),
        sa.PrimaryKeyConstraint('report'),
    )
    # The raids that came from a log start exactly with their first pull
    op.execute("""
        UPDATE raids SET was_found = true
        WHERE created_by_id IS NULL AND starts_at = (
            SELECT date_trunc('minute', min(started_at)) FROM boss_pulls WHERE raid_id = raids.id
        )
    """)
    # A raid with only one boss has no parts
    op.execute("UPDATE raids SET continues_id = NULL WHERE instance = 'onyxias_lair'")


def downgrade() -> None:
    """Downgrade schema."""
    op.execute("UPDATE signups SET status = 'yes' WHERE status = 'late'")
    op.execute("UPDATE signups SET status = 'maybe' WHERE status = 'bench'")
    op.drop_table('log_owners')
    op.drop_column('discord_signups', 'entered_at')
    op.drop_column('guests', 'created_at')
    op.drop_column('signups', 'created_at')
    op.drop_column('guests', 'spec')
    op.drop_column('signups', 'spec')
    op.drop_column('raids', 'proposal')
    op.drop_column('raids', 'was_found')
