from datetime import date, datetime

from sqlalchemy import DateTime, ForeignKey, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from raid_calendar.core.db import Base
from raid_calendar.core.instances import Instance
from raid_calendar.models.enums import Role, enum_column


class OutsideLog(Base):
    """A log of other people where some of our characters appear."""

    __tablename__ = "outside_logs"

    code: Mapped[str] = mapped_column(String(40), primary_key=True)
    # Number of each fight where we saw one of ours -> when the boss died
    kills: Mapped[dict[str, str]] = mapped_column(JSONB)
    last_kill_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # empty: pending


class OutsidePerformance(Base):
    """What a character did in a kill away from the group. A boss dies once per week for each one,
    so two logs of the same fight are only one row."""

    __tablename__ = "outside_performances"

    character_id: Mapped[int] = mapped_column(
        ForeignKey("characters.id", ondelete="CASCADE"), primary_key=True
    )
    week: Mapped[date] = mapped_column(primary_key=True)
    boss: Mapped[str] = mapped_column(String(60), primary_key=True)
    instance: Mapped[Instance] = mapped_column(enum_column(Instance))
    killed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    report: Mapped[str] = mapped_column(String(40))
    fight_id: Mapped[int]
    role: Mapped[Role] = mapped_column(enum_column(Role))
    amount: Mapped[float]
    percent: Mapped[float | None]
