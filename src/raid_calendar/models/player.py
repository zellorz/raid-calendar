from datetime import datetime

from sqlalchemy import (
    BigInteger,
    ColumnElement,
    DateTime,
    ForeignKey,
    Index,
    String,
    false,
    func,
    or_,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from raid_calendar.core.db import Base
from raid_calendar.models.enums import Role, WowClass, enum_column

RAID_LEVEL = 60


class Player(Base):
    """A person in the group. There are no passwords: each one just picks their name."""

    __tablename__ = "players"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(40))
    # Random ID of the browser that created the player, to allow only one per device
    device_id: Mapped[str | None] = mapped_column(String(64), unique=True)
    # Who they are in Discord, for those who have said it
    discord_id: Mapped[str | None] = mapped_column(String(22), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    characters: Mapped[list["Character"]] = relationship(
        back_populates="player",
        order_by="Character.id",
        passive_deletes="all",  # the database deletes them, together with their signups
    )


class Character(Base):
    """A WoW character. One player can have several (main and alts). The ones of the guild are here
    even if nobody has said that they are theirs."""

    __tablename__ = "characters"

    id: Mapped[int] = mapped_column(primary_key=True)
    player_id: Mapped[int | None] = mapped_column(
        ForeignKey("players.id", ondelete="CASCADE"), index=True
    )
    # Its number for Blizzard, which stays the same after changing its name
    blizzard_id: Mapped[int | None] = mapped_column(BigInteger, unique=True)
    in_guild: Mapped[bool] = mapped_column(default=False, server_default=false())
    level: Mapped[int | None]  # empty until Blizzard says it
    name: Mapped[str] = mapped_column(String(40))
    wow_class: Mapped[WowClass] = mapped_column(enum_column(WowClass))
    role: Mapped[Role] = mapped_column(enum_column(Role))
    # Archived instead of deleted, so past raids keep who was there
    is_archived: Mapped[bool] = mapped_column(default=False)
    # Only if the person has chosen it. If not, it is the first one of level 60
    is_main: Mapped[bool] = mapped_column(default=False, server_default=false())
    # Last time we looked for its kills in Warcraft Logs
    logs_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # And for its numbers in all of them
    history_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    player: Mapped[Player | None] = relationship(back_populates="characters")

    @property
    def person(self) -> int:
        """To count people and not characters. Without a player, each one is someone else."""
        return self.player_id or -self.id

    @classmethod
    def may_raid(cls) -> ColumnElement[bool]:
        """Logs are only for level 60. If we don't know the level, we look."""
        return or_(cls.level.is_(None), cls.level >= RAID_LEVEL)


# Names are unique ignoring upper and lower case
Index("uq_players_name_lower", func.lower(Player.name), unique=True)
Index("uq_characters_name_lower", func.lower(Character.name), unique=True)
