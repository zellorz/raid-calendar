from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, Integer, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from raid_calendar.core.db import Base


class Schedule(Base):
    """The hours when a person could raid: in a usual week, or in one week in particular."""

    __tablename__ = "schedules"
    # Two empty weeks count as the same one, so there is only one usual week for each person
    __table_args__ = (UniqueConstraint("player_id", "week", postgresql_nulls_not_distinct=True),)

    id: Mapped[int] = mapped_column(primary_key=True)
    player_id: Mapped[int] = mapped_column(ForeignKey("players.id", ondelete="CASCADE"))
    week: Mapped[date | None] = mapped_column(Date)  # its Wednesday. Empty: the usual week
    # Counted from the first midnight of that Wednesday: 22 is Wednesday at 22:00, 25 the 01:00 of
    # that same night, and 46 is Thursday at 22:00
    hours: Mapped[list[int]] = mapped_column(ARRAY(Integer))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
