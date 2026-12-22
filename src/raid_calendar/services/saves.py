"""Work out which characters are saved in a given week.

Saves are not stored for our own raids: they are derived from who went and which bosses died.
That way, correcting a raid also corrects the saves. Only raids done elsewhere are marked by hand.
"""

from collections import defaultdict
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from raid_calendar.core.instances import Instance
from raid_calendar.core.weeks import week_bounds
from raid_calendar.models import BossKill, ManualSave, Raid, Signup, SignupStatus
from raid_calendar.schemas.raid import SaveRead


def get_saves(db: Session, week: date) -> list[SaveRead]:
    start, end = week_bounds(week)
    rows = db.execute(
        select(Signup.character_id, Raid.instance, BossKill.boss)
        .join(Raid, Raid.id == Signup.raid_id)
        .join(BossKill, BossKill.raid_id == Raid.id)
        .where(
            Raid.starts_at >= start,
            Raid.starts_at < end,
            Signup.status == SignupStatus.YES,
            Signup.character_id.is_not(None),
        )
    )
    # A set, because the same boss only counts once per week
    killed: dict[tuple[int, Instance], set[str]] = defaultdict(set)
    for character_id, instance, boss in rows:
        killed[character_id, instance].add(boss)

    saves = {
        key: SaveRead(character_id=key[0], instance=key[1], bosses=len(bosses), source="raid")
        for key, bosses in killed.items()
    }
    for manual in db.scalars(select(ManualSave).where(ManualSave.week == week)):
        key = (manual.character_id, manual.instance)
        if key not in saves or manual.bosses > saves[key].bosses:
            saves[key] = SaveRead(
                character_id=key[0], instance=key[1], bosses=manual.bosses, source="manual"
            )
    return sorted(saves.values(), key=lambda save: (save.character_id, save.instance))
