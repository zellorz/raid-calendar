from datetime import date

from sqlalchemy import Date, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from raid_calendar.core.db import Base


class SpecialDay(Base):
    """A day with something to say about it: Christmas, holidays, a birthday… Raids can still be
    proposed on it."""

    __tablename__ = "special_days"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    title: Mapped[str] = mapped_column(String(40))
    message: Mapped[str] = mapped_column(String(500), default="")
    color: Mapped[str] = mapped_column(String(7))  # "#c0392b"
    picture_id: Mapped[str | None] = mapped_column(ForeignKey("pictures.id"))
