"""Work out which characters are saved in a given week.

Saves are not stored for our own raids: they are derived from who went and which bosses died.
That way, correcting a raid also corrects the saves. What each one killed elsewhere comes from
public logs (see kills.py), and what is not there can be marked by hand.
"""

from collections import defaultdict
from datetime import date, datetime

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, selectinload

from raid_calendar.core.instances import Instance
from raid_calendar.core.weeks import week_bounds, week_start_of
from raid_calendar.models import CharacterKill, ManualSave, Raid, SignupStatus
from raid_calendar.schemas.raid import SaveRead
from raid_calendar.services.warcraft_logs import REPORT_CODE


def get_saves(db: Session, week: date) -> list[SaveRead]:
    start, end = week_bounds(week)
    raids = db.scalars(
        select(Raid)
        .where(Raid.starts_at >= start, Raid.starts_at < end)
        .options(selectinload(Raid.signups), selectinload(Raid.kills), selectinload(Raid.pulls))
    )
    # A set, because the same boss only counts once per week
    killed: dict[tuple[int, Instance], set[str]] = defaultdict(set)
    # Which bosses can be seen dying in each log
    logs: dict[tuple[int, Instance], dict[str, set[str]]] = defaultdict(lambda: defaultdict(set))
    for raid in raids:
        if not raid.kills:
            continue
        # Joining the second day gives the save of the whole raid, with what died before
        parts = [raid, *raid.earlier_parts()]
        bosses = {kill.boss for part in parts for kill in part.kills}
        seen_in = [(pull.report, pull.boss) for p in parts for pull in p.pulls if pull.is_kill]
        for part in parts:  # imported before we kept every pull
            if not part.pulls and part.log_url and (code := REPORT_CODE.search(part.log_url)):
                seen_in += [(code[1], kill.boss) for kill in part.kills]
        for signup in raid.signups:
            if signup.status == SignupStatus.YES and signup.character_id is not None:
                killed[signup.character_id, raid.instance] |= bosses
                for report, boss in seen_in:
                    logs[signup.character_id, raid.instance][report].add(boss)

    saves = {
        key: SaveRead(character_id=key[0], instance=key[1], bosses=len(bosses), source="raid")
        for key, bosses in killed.items()
    }
    seen: dict[tuple[int, Instance], list[CharacterKill]] = defaultdict(list)
    for kill in db.scalars(
        select(CharacterKill).where(CharacterKill.week == week).order_by(CharacterKill.boss)
    ):
        seen[kill.character_id, kill.instance].append(kill)
    for key, kills in seen.items():
        others = [kill for kill in kills if kill.boss not in killed[key]]
        if others:  # something that our raids don't explain
            saves[key] = SaveRead(
                character_id=key[0],
                instance=key[1],
                bosses=len(killed[key]) + len(others),
                source="log",
            )
            for kill in others:
                if kill.report:
                    logs[key][kill.report].add(kill.boss)
    for manual in db.scalars(select(ManualSave).where(ManualSave.week == week)):
        key = (manual.character_id, manual.instance)
        if key not in saves:  # what a log or a raid says is a fact, and always wins
            saves[key] = SaveRead(
                character_id=key[0], instance=key[1], bosses=manual.bosses, source="manual"
            )
    for key, save in saves.items():
        save.reports = needed_logs(logs[key])
    return sorted(saves.values(), key=lambda save: (save.character_id, save.instance))


def needed_logs(logs: dict[str, set[str]]) -> list[str]:
    """The fewest logs with all the bosses. Several people often record the same fights."""
    needed, seen = [], set()
    while logs:
        best = max(logs, key=lambda report: len(logs[report] - seen))
        if not logs[best] - seen:
            break
        needed.append(best)
        seen |= logs[best]
    return needed


def add_kill(
    db: Session,
    character_id: int,
    instance: Instance,
    boss: str,
    killed_at: datetime,
    report: str | None = None,
) -> None:
    """Write down a kill. Finding it again changes nothing, except if now we have the log."""
    query = insert(CharacterKill).values(
        character_id=character_id,
        week=week_start_of(killed_at),
        instance=instance,
        boss=boss,
        report=report,
    )
    db.execute(
        query.on_conflict_do_update(
            index_elements=["character_id", "week", "instance", "boss"],
            set_={"report": func.coalesce(CharacterKill.report, query.excluded.report)},
        )
    )
