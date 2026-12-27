"""The dates of a raid in a week. Until one of them is done they are only options to vote for.

All the raids of the same instance in the same week share the save, so they are one group: what
dies in one is already dead in the next ones, and once everything is dead the rest are not needed.
"""

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from raid_calendar.core.instances import INSTANCES, Instance
from raid_calendar.core.weeks import week_bounds, week_start_of
from raid_calendar.models import Raid


def get_group(db: Session, instance: Instance, moment: datetime) -> list[Raid]:
    start, end = week_bounds(week_start_of(moment))
    query = (
        select(Raid)
        .where(Raid.instance == instance, Raid.starts_at >= start, Raid.starts_at < end)
        .order_by(Raid.starts_at, Raid.id)
    )
    return list(db.scalars(query))


def is_complete(raid: Raid) -> bool:
    """Nothing left to do in this save, or the admin has said so."""
    if raid.is_finished:
        return True
    dead = {kill.boss for part in [raid, *raid.earlier_parts()] for kill in part.kills}
    return dead >= set(INSTANCES[raid.instance].bosses)


def arrange(db: Session, instance: Instance, moment: datetime) -> Raid | None:
    """Make every option continue the last raid done before it, if that one was not finished.
    Returns the raid that is still unfinished at the end of the week.

    The group can do the same raid twice in a week, with other characters. Then it is not a second
    part: the same bosses die again."""
    pending = None
    if len(INSTANCES[instance].bosses) == 1:  # there is nothing to go on with
        return None
    for raid in get_group(db, instance, moment):
        if not raid.was_done:
            raid.continues = pending
            continue
        if raid.is_live:  # nobody has said what it is, so its kills say it
            raid.continues = pending if pending and not repeats(raid, pending) else None
            continue
        if not raid.is_of_group:  # only some of us, with other people
            continue
        if not is_complete(raid):
            pending = raid
        elif pending in raid.earlier_parts():
            pending = None
    return pending


def repeats(raid: Raid, earlier: Raid) -> bool:
    dead = {kill.boss for part in [earlier, *earlier.earlier_parts()] for kill in part.kills}
    return any(kill.boss in dead for kill in raid.kills)


def settle(db: Session, raid: Raid) -> bool:
    """After a change in what died: the other dates of the week go on from there. If nothing is
    left to do, they are not needed. True if some went away."""
    db.flush()
    pending = arrange(db, raid.instance, raid.starts_at)
    if not is_complete(raid) or not raid.is_of_group or pending is not None:
        return False
    return retire_options(db, raid.instance, raid.starts_at)


def add_options(
    db: Session, instance: Instance, dates: list[datetime], notes: str, player_id: int | None
) -> list[Raid]:
    """Create one raid per date. A date that was there already is not repeated."""
    raids = []
    for starts_at in sorted(set(dates)):
        raid = next(
            (raid for raid in get_group(db, instance, starts_at) if raid.starts_at == starts_at),
            None,
        )
        if raid is None:
            raid = Raid(
                instance=instance, starts_at=starts_at, notes=notes, created_by_id=player_id
            )
            db.add(raid)
        raid.is_retired = False
        db.flush()
        raids.append(raid)
    for raid in raids:
        arrange(db, instance, raid.starts_at)
    return raids


def retire_options(db: Session, instance: Instance, moment: datetime) -> bool:
    """The raid is over for this week: hide the dates that nobody did. True if there were any."""
    left = [
        raid
        for raid in get_group(db, instance, moment)
        if not raid.was_done and not raid.is_retired
    ]
    for raid in left:
        raid.is_retired = True
    return bool(left)


def finish(db: Session, raid: Raid) -> bool:
    """Enough for this week, even with bosses alive. False if nobody has gone yet."""
    done = [other for other in get_group(db, raid.instance, raid.starts_at) if other.is_of_group]
    if not done:
        return False
    done[-1].is_finished = True
    retire_options(db, raid.instance, raid.starts_at)
    return True


def reopen(db: Session, raid: Raid) -> list[Raid]:
    """The opposite. Returns the dates that come back: the ones still to come."""
    back = []
    for other in get_group(db, raid.instance, raid.starts_at):
        other.is_finished = False
        if other.is_retired and other.starts_at > datetime.now(UTC):
            other.is_retired = False
            back.append(other)
    db.flush()
    arrange(db, raid.instance, raid.starts_at)
    return back


def restore(db: Session, raid: Raid) -> None:
    """Bring back only one date. The group wants to go on, so the raid is not finished."""
    for other in get_group(db, raid.instance, raid.starts_at):
        other.is_finished = False
    raid.is_retired = False
    db.flush()
    arrange(db, raid.instance, raid.starts_at)
