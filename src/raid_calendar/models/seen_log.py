from datetime import datetime

from sqlalchemy import DateTime, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from raid_calendar.core.db import Base
from raid_calendar.core.instances import Instance
from raid_calendar.models.enums import enum_column


class SeenLog(Base):
    """What a public log says about one instance. It is there because one of our characters is in
    it, whoever recorded it. The raids that people do come from here (see outings.py)."""

    __tablename__ = "seen_logs"

    report: Mapped[str] = mapped_column(String(40), primary_key=True)
    instance: Mapped[Instance] = mapped_column(enum_column(Instance), primary_key=True)
    first_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    last_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    data: Mapped[dict] = mapped_column(JSONB)  # every pull and who was in it
    # What the admin says about it being a raid of the group. Empty: it depends on how many came
    is_ours: Mapped[bool | None]
    applied: Mapped[int] = mapped_column(default=0)  # pulls it had when we added it to our raid
