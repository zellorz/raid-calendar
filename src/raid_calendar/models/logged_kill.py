from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from raid_calendar.core.db import Base
from raid_calendar.core.instances import Instance
from raid_calendar.models.enums import Role, enum_column


class LoggedKill(Base):
    """What a character did in a kill, from its page in Warcraft Logs: with us or with anyone."""

    __tablename__ = "logged_kills"

    character_id: Mapped[int] = mapped_column(
        ForeignKey("characters.id", ondelete="CASCADE"), primary_key=True
    )
    report: Mapped[str] = mapped_column(String(40), primary_key=True)
    fight_id: Mapped[int] = mapped_column(primary_key=True)
    instance: Mapped[Instance] = mapped_column(enum_column(Instance))
    boss: Mapped[str] = mapped_column(String(60))
    killed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    role: Mapped[Role] = mapped_column(enum_column(Role))
    amount: Mapped[float]
    percent: Mapped[float | None]
