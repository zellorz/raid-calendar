"""What the group and each character have killed so far."""

from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from raid_calendar.core.instances import INSTANCES
from raid_calendar.models import BossKill, BossLog, CharacterKill, Raid, Signup, SignupStatus
from raid_calendar.schemas.raid import BossProgress, CharacterRaids, InstanceProgress
from raid_calendar.services.raid_photo import OVER_AFTER

SINGLE_BOSS = [instance for instance, info in INSTANCES.items() if len(info.bosses) == 1]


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
    elsewhere = db.execute(
        select(CharacterKill.instance, CharacterKill.boss)
        .where(CharacterKill.instance.in_(SINGLE_BOSS))
        .distinct()
    )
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
        )
        .group_by(BossLog.boss)
    )
    return {boss: seconds for boss, seconds in db.execute(query)}


def get_character_raids(db: Session, character_id: int) -> CharacterRaids:
    raids = db.scalars(
        select(Raid.id)
        .join(Signup, Signup.raid_id == Raid.id)
        .where(
            Signup.character_id == character_id,
            Signup.status == SignupStatus.YES,
            Raid.starts_at < datetime.now(UTC) - OVER_AFTER,
            # Not the options that nobody did
            Raid.log_url.is_not(None) | Raid.kills.any(),
        )
    ).all()
    with_us = select(BossKill.boss).where(BossKill.raid_id.in_(raids))
    elsewhere = select(CharacterKill.boss).where(CharacterKill.character_id == character_id)
    # A union doesn't repeat: each boss counts once
    return CharacterRaids(raids=len(raids), bosses=len(db.scalars(with_us.union(elsewhere)).all()))
