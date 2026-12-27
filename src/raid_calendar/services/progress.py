"""What the group and each character have killed so far.

A raid is ours with only a few of us in it (see MIN_PEOPLE in outings.py), and the website shows it
as such. Here the rule is stricter on purpose: at least half of the people in it have to be of the
group. If not, three of us in a full pug would be progress of the group.
"""

from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from raid_calendar.core.instances import INSTANCES
from raid_calendar.models import (
    BossKill,
    BossLog,
    CharacterKill,
    Guest,
    Raid,
    Signup,
    SignupStatus,
)
from raid_calendar.schemas.raid import BossProgress, CharacterRaids, InstanceProgress
from raid_calendar.services.raid_photo import OVER_AFTER

SINGLE_BOSS = [instance for instance, info in INSTANCES.items() if len(info.bosses) == 1]


# Half of the people or more are of the group. It is not stored, so it follows any correction of who
# came
COUNTS = (
    select(func.count())
    .where(Signup.raid_id == Raid.id, Signup.status == SignupStatus.YES)
    .correlate(Raid)
    .scalar_subquery()
    >= select(func.count()).where(Guest.raid_id == Raid.id).correlate(Raid).scalar_subquery()
)


def get_progress(db: Session) -> list[InstanceProgress]:
    rows = db.execute(
        select(Raid.id, Raid.instance, Raid.starts_at, BossKill.boss, BossLog.kill_seconds)
        .join(BossKill, BossKill.raid_id == Raid.id)
        # Outer join: most kills have no log, and they count anyway
        .outerjoin(BossLog, (BossLog.raid_id == Raid.id) & (BossLog.boss == BossKill.boss))
        .where(COUNTS)
        .order_by(Raid.starts_at)
    )
    progress = {
        (instance, boss): BossProgress(
            boss=boss,
            kills=0,
            first_raid_id=None,
            first_killed_at=None,
            best_seconds=None,
            by_ourselves=False,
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
    # A single boss is not something to progress in: everyone does it on their own
    alone = select(CharacterKill.instance, CharacterKill.boss).where(
        CharacterKill.instance.in_(SINGLE_BOSS)
    )
    with_others = (
        select(Raid.instance, BossKill.boss)
        .join(BossKill, BossKill.raid_id == Raid.id)
        .where(Raid.instance.in_(SINGLE_BOSS), ~COUNTS)
    )
    elsewhere = db.execute(alone.union(with_others))
    for instance, boss in elsewhere:
        if entry := progress.get((instance, boss)):
            entry.by_ourselves = entry.kills == 0
    return [
        InstanceProgress(
            instance=instance, bosses=[progress[instance, boss] for boss in info.bosses]
        )
        for instance, info in INSTANCES.items()
    ]


def get_records(db: Session, raid: Raid) -> dict[str, int]:
    """The best time of the group in each boss, before that raid."""
    query = (
        select(BossLog.boss, func.min(BossLog.kill_seconds))
        .join(Raid, Raid.id == BossLog.raid_id)
        .where(
            Raid.instance == raid.instance,
            Raid.starts_at < raid.starts_at,
            BossLog.kill_seconds.is_not(None),
            COUNTS,
        )
        .group_by(BossLog.boss)
    )
    return {boss: seconds for boss, seconds in db.execute(query)}


def get_character_raids(db: Session, character_id: int) -> CharacterRaids:
    raids = db.execute(
        select(Raid.id, COUNTS)
        .join(Signup, Signup.raid_id == Raid.id)
        .where(
            Signup.character_id == character_id,
            Signup.status == SignupStatus.YES,
            Raid.starts_at < datetime.now(UTC) - OVER_AFTER,
            # Not the options that nobody did
            Raid.log_url.is_not(None) | Raid.kills.any(),
        )
    ).all()
    with_us = select(BossKill.boss).where(BossKill.raid_id.in_([raid_id for raid_id, _ in raids]))
    elsewhere = select(CharacterKill.boss).where(CharacterKill.character_id == character_id)
    # A union doesn't repeat: each boss counts once
    return CharacterRaids(
        raids=sum(counts for _, counts in raids),
        bosses=len(db.scalars(with_us.union(elsewhere)).all()),
    )
