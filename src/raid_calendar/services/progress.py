"""What the group has killed so far, taken from every raid in the calendar."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from raid_calendar.core.instances import INSTANCES
from raid_calendar.models import BossKill, BossLog, Raid
from raid_calendar.schemas.raid import BossProgress, InstanceProgress


def get_progress(db: Session) -> list[InstanceProgress]:
    rows = db.execute(
        select(Raid.id, Raid.instance, Raid.starts_at, BossKill.boss, BossLog.kill_seconds)
        .join(BossKill, BossKill.raid_id == Raid.id)
        # Outer join: most kills have no log, and they count anyway
        .outerjoin(BossLog, (BossLog.raid_id == Raid.id) & (BossLog.boss == BossKill.boss))
        .order_by(Raid.starts_at)
    )
    progress = {
        (instance, boss): BossProgress(
            boss=boss, kills=0, first_raid_id=None, first_killed_at=None, best_seconds=None
        )
        for instance, info in INSTANCES.items()
        for boss in info.bosses
    }
    for raid_id, instance, starts_at, boss, seconds in rows:
        entry = progress.get((instance, boss))
        if entry is None:
            continue
        if entry.kills == 0:  # rows come in date order, so this is the first kill
            entry.first_raid_id, entry.first_killed_at = raid_id, starts_at
        entry.kills += 1
        if seconds is not None:
            entry.best_seconds = min(seconds, entry.best_seconds or seconds)
    return [
        InstanceProgress(
            instance=instance, bosses=[progress[instance, boss] for boss in info.bosses]
        )
        for instance, info in INSTANCES.items()
    ]
