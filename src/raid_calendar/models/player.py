from sqlalchemy import ForeignKey, Index, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from raid_calendar.core.db import Base
from raid_calendar.models.enums import Role, WowClass, enum_column


class Player(Base):
    """A person in the group. There are no passwords: each one just picks their name."""

    __tablename__ = "players"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(40))
    characters: Mapped[list["Character"]] = relationship(
        back_populates="player", order_by="Character.id", cascade="all, delete-orphan"
    )


class Character(Base):
    """A WoW character. One player can have several (main and alts)."""

    __tablename__ = "characters"

    id: Mapped[int] = mapped_column(primary_key=True)
    player_id: Mapped[int] = mapped_column(ForeignKey("players.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(40))
    wow_class: Mapped[WowClass] = mapped_column(enum_column(WowClass))
    role: Mapped[Role] = mapped_column(enum_column(Role))
    # Archived instead of deleted, so past raids keep who was there
    is_archived: Mapped[bool] = mapped_column(default=False)

    player: Mapped[Player] = relationship(back_populates="characters")


# Names are unique ignoring upper and lower case
Index("uq_players_name_lower", func.lower(Player.name), unique=True)
Index("uq_characters_name_lower", func.lower(Character.name), unique=True)
