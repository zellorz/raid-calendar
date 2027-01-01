from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, LargeBinary, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from raid_calendar.core.db import Base


class Picture(Base):
    """A picture of a character, without the empty space around it."""

    __tablename__ = "pictures"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)  # hash of the data
    # Deferred: only read from the database when the picture itself is asked for
    data: Mapped[bytes] = mapped_column(LargeBinary, deferred=True)
    width: Mapped[int]
    height: Mapped[int]
    center: Mapped[float]  # where the character stands, from 0 (left) to 1 (right)


class CharacterSheet(Base):
    """The last copy we have of what Blizzard says about a character."""

    __tablename__ = "character_sheets"

    character_id: Mapped[int] = mapped_column(
        ForeignKey("characters.id", ondelete="CASCADE"), primary_key=True
    )
    name: Mapped[str] = mapped_column(String(40))  # asked with this name; a new one means again
    data: Mapped[dict | None] = mapped_column(JSONB)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # The last try can fail while the data is still good
    checked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    error: Mapped[str | None] = mapped_column(String(200))
    avatar_id: Mapped[str | None] = mapped_column(ForeignKey("pictures.id"))  # only the head
    portrait_id: Mapped[str | None] = mapped_column(ForeignKey("pictures.id"))

    portrait: Mapped[Picture | None] = relationship(foreign_keys=portrait_id)


class GameItem(Base):
    """Icon and level of an item. They hardly ever change, so they are kept for good."""

    __tablename__ = "game_items"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    icon: Mapped[str | None] = mapped_column(String(300))
    level: Mapped[int | None]
    # Name, color and stats, only for the loot that our lists of each boss don't have
    details: Mapped[dict | None] = mapped_column(JSONB)
