from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from raid_calendar.core.db import Base


class Guild(Base):
    """The guild of the website, as Blizzard has it. Its members are in `characters`."""

    __tablename__ = "guilds"

    slug: Mapped[str] = mapped_column(String(80), primary_key=True)
    name: Mapped[str] = mapped_column(String(60))
    founded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    colors: Mapped[dict] = mapped_column(JSONB)  # of the parts of its emblem, like "#b1002e"
    emblem_id: Mapped[str | None] = mapped_column(ForeignKey("pictures.id"))
    # What happened before we knew the guild is not looked at again with everyone in it
    first_read_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    read_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
