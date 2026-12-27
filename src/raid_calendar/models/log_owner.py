from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column

from raid_calendar.core.db import Base


class LogOwner(Base):
    """Who recorded each log of our raids: the name of their account in Warcraft Logs."""

    __tablename__ = "log_owners"

    report: Mapped[str] = mapped_column(String(40), primary_key=True)
    name: Mapped[str | None] = mapped_column(String(80))  # empty when it does not say it
