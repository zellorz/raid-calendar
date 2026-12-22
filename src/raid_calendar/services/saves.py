"""Work out which characters are saved in a given week.

Saves are not stored for our own raids: they are derived from who went and which bosses died.
That way, correcting a raid also corrects the saves. Only raids done elsewhere are marked by hand.
"""

from collections import defaultdict
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from raid_calendar.core.instances import Instance
from raid_calendar.core.weeks import week_bounds
from raid_calendar.models import ManualSave, Raid, SignupStatus
from raid_calendar.schemas.raid import SaveRead


def get_saves(db: Session, week: date) -> list[SaveRead]:
    start, end = week_bounds(week)
    raids = db.scalars(
        select(Raid)
        .where(Raid.starts_at >= start, Raid.starts_at < end)
        .options(selectinload(Raid.signups), selectinload(Raid.kills))
    )
    # A set, because the same boss only counts once per week
    killed: dict[tuple[int, Instance], set[str]] = defaultdict(set)
    for raid in raids:
        if not raid.kills:
            continue
        # Joining the second day gives the save of the whole raid, with what died before
        bosses = {kill.boss for part in [raid, *raid.earlier_parts()] for kill in part.kills}
        for signup in raid.signups:
            if signup.status == SignupStatus.YES and signup.character_id is not None:
                killed[signup.character_id, raid.instance] |= bosses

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
