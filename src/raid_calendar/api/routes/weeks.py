from datetime import UTC, date, datetime

from fastapi import APIRouter, BackgroundTasks, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from raid_calendar.api.deps import DbSession, IsAdmin
from raid_calendar.api.routes.players import get_character
from raid_calendar.api.routes.raids import raid_to_read
from raid_calendar.core.config import settings
from raid_calendar.core.instances import INSTANCES, Instance
from raid_calendar.core.weeks import RESET_WEEKDAY, WEEK, week_bounds, week_start_of
from raid_calendar.models import (
    LogOwner,
    ManualSave,
    Performance,
    Raid,
    RaidLook,
    Signup,
    SpecialDay,
)
from raid_calendar.schemas.raid import (
    BossRead,
    CharacterRaids,
    InstanceProgress,
    InstanceRead,
    MetaRead,
    PerformanceItem,
    PerformanceRead,
    SaveWrite,
    WeekRead,
)
from raid_calendar.services import blizzard, kills, raid_helper
from raid_calendar.services.bosses import read_boss
from raid_calendar.services.history import get_history, refresh_history
from raid_calendar.services.outings import get_timeline
from raid_calendar.services.progress import get_character_raids, get_progress
from raid_calendar.services.saves import get_saves
from raid_calendar.services.warcraft_logs import fight_url, is_configured

router = APIRouter(tags=["weeks"])


def check_week(week: date) -> None:
    if week.weekday() != RESET_WEEKDAY:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "A raid week starts on Wednesday"
        )
    if not 2020 <= week.year <= 2100:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Date out of range")


@router.get("/meta")
def read_meta(admin: IsAdmin) -> MetaRead:
    return MetaRead(
        timezone=settings.timezone,
        is_admin=admin,
        invite_word=settings.invite_word,
        can_read_logs=is_configured(),
        has_sheets=blizzard.is_configured(),
        has_logs=is_configured(),
        has_discord=raid_helper.is_configured(),
        instances=[
            InstanceRead(
                slug=slug,
                name=info.name,
                short_name=info.short_name,
                size=info.size,
                bosses=list(info.bosses),
            )
            for slug, info in INSTANCES.items()
        ],
    )


@router.get("/progress")
def read_progress(db: DbSession) -> list[InstanceProgress]:
    """First kill, number of kills and best time of every boss."""
    return get_progress(db)


@router.get("/characters/{character_id}/raids")
def read_character_raids(character_id: int, db: DbSession) -> CharacterRaids:
    """How many raids it has come to and how many bosses it has killed."""
    get_character(db, character_id)
    return get_character_raids(db, character_id)


@router.get("/characters/{character_id}/performances")
def read_character_performances(character_id: int, db: DbSession) -> list[PerformanceRead]:
    """What it did in every boss, with us and with other people, from the oldest one."""
    get_character(db, character_id)
    rows = db.execute(
        select(Performance, Raid.instance, Raid.starts_at)
        .join(Raid, Raid.id == Performance.raid_id)
        .where(Performance.character_id == character_id)
        .order_by(Raid.starts_at, Raid.id)
    )
    found = [
        PerformanceRead(
            **PerformanceItem.model_validate(performance).model_dump(),
            raid_id=performance.raid_id,
            instance=instance,
            starts_at=starts_at,
        )
        for performance, instance, starts_at in rows
    ]
    found += [
        PerformanceRead(
            **PerformanceItem.model_validate(kill).model_dump(),
            raid_id=None,
            url=fight_url(kill.report, kill.fight_id),
            instance=kill.instance,
            starts_at=kill.killed_at,
        )
        for kill in get_history(db, character_id)
    ]
    return sorted(found, key=lambda entry: entry.starts_at)


@router.post("/characters/{character_id}/performances/refresh")
def refresh_character_performances(character_id: int, db: DbSession) -> list[PerformanceRead]:
    """The same, but asking Warcraft Logs first. It can take some seconds."""
    if is_configured():
        refresh_history(db, get_character(db, character_id))
    return read_character_performances(character_id, db)


@router.get("/bosses/{instance}/{boss}")
def read_one_boss(instance: Instance, boss: str, db: DbSession) -> BossRead:
    """Its loot, and how it went in our raids."""
    if boss not in INSTANCES[instance].bosses:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Boss not found")
    return read_boss(db, instance, boss)


@router.get("/weeks/current")
def read_current_week(db: DbSession, background: BackgroundTasks) -> WeekRead:
    return read_week(week_start_of(datetime.now(UTC)), db, background)


@router.get("/weeks/{week}")
def read_week(week: date, db: DbSession, background: BackgroundTasks) -> WeekRead:
    """Everything the front end needs to draw one week."""
    check_week(week)
    background.add_task(kills.refresh_kills)
    background.add_task(raid_helper.refresh)
    start, end = week_bounds(week)
    raids = db.scalars(
        select(Raid)
        .where(Raid.starts_at >= start, Raid.starts_at < end)
        .order_by(Raid.starts_at)
        # Load the related rows in one query per table instead of one per raid
        .options(
            selectinload(Raid.signups).joinedload(Signup.character),
            selectinload(Raid.guests),
            selectinload(Raid.kills),
            selectinload(Raid.loot),
            selectinload(Raid.boss_logs),
            selectinload(Raid.pulls),
            selectinload(Raid.performances),
            selectinload(Raid.looks).joinedload(RaidLook.picture),
            selectinload(Raid.discord_signups),
        )
    ).all()
    timeline = get_timeline(db, raids, start, end)
    reports = {pull.report for raid in raids for pull in raid.pulls}
    reports |= {report for outing in timeline for report in outing.reports}
    return WeekRead(
        week=week,
        starts_at=start,
        ends_at=end,
        is_current=start <= datetime.now(UTC) < end,
        raids=[raid_to_read(raid) for raid in raids],
        outings=timeline,
        saves=get_saves(db, week),
        previous_saves=get_saves(db, week - WEEK),
        log_owners=dict(
            db.execute(
                select(LogOwner.report, LogOwner.name).where(
                    LogOwner.name.is_not(None),
                    LogOwner.report.in_(reports),
                )
            ).all()
        ),
        special_days=db.scalars(
            select(SpecialDay)
            .where(SpecialDay.day >= week, SpecialDay.day < week + WEEK)
            .order_by(SpecialDay.day)
        ).all(),
    )


@router.put("/saves", status_code=status.HTTP_204_NO_CONTENT)
def set_manual_save(data: SaveWrite, db: DbSession) -> None:
    """Mark a save from a raid that nobody recorded (0 bosses removes it)."""
    check_week(data.week)
    get_character(db, data.character_id)
    if data.bosses > len(INSTANCES[data.instance].bosses):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Too many bosses")
    if any(
        save.source != "manual"
        for save in get_saves(db, data.week)
        if (save.character_id, save.instance) == (data.character_id, data.instance)
    ):
        raise HTTPException(status.HTTP_409_CONFLICT, "That save comes from a log or a raid")
    save = db.get(ManualSave, (data.character_id, data.instance, data.week))
    if data.bosses == 0:
        if save:
            db.delete(save)
    elif save:
        save.bosses = data.bosses
    else:
        db.add(ManualSave(**data.model_dump()))
    db.commit()
