from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from raid_calendar.api.deps import DbSession, require_admin
from raid_calendar.api.routes.players import get_character, get_player
from raid_calendar.core.config import settings
from raid_calendar.core.instances import INSTANCES
from raid_calendar.core.weeks import week_start_of
from raid_calendar.models import (
    BossKill,
    BossLog,
    Character,
    Guest,
    LootAward,
    Raid,
    Signup,
    SignupStatus,
    WowClass,
)
from raid_calendar.schemas.raid import (
    BossLogItem,
    GuestWrite,
    KillsWrite,
    LogApply,
    LogPlayerRead,
    LogPreview,
    LogRead,
    LootImport,
    LootImportResult,
    RaidContinue,
    RaidCreate,
    RaidRead,
    RaidUpdate,
    SignupWrite,
)
from raid_calendar.services.gargul import InvalidExportError, parse_export
from raid_calendar.services.log_import import match_log
from raid_calendar.services.warcraft_logs import (
    LogError,
    fetch_fights,
    is_configured,
    normalize_name,
)

router = APIRouter(prefix="/raids", tags=["raids"])

# A Gargul export can hold many nights: only awards given around the raid are imported
LOOT_BEFORE = timedelta(hours=1)
LOOT_AFTER = timedelta(hours=8)


def get_raid(db: Session, raid_id: int) -> Raid:
    raid = db.get(Raid, raid_id)
    if raid is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Raid not found")
    return raid


def to_aware(local: datetime) -> datetime:
    """Attach the group's time zone to a time typed in the form."""
    return local.replace(tzinfo=ZoneInfo(settings.timezone))


def read_raid(db: Session, raid: Raid) -> RaidRead:
    db.refresh(raid)  # reload it with the rows that were just changed
    return raid_to_read(raid)


def raid_to_read(raid: Raid) -> RaidRead:
    # Some fields are calculated, so they are passed next to the stored ones
    earlier = raid.earlier_parts()
    return RaidRead(
        id=raid.id,
        instance=raid.instance,
        starts_at=raid.starts_at,
        week=week_start_of(raid.starts_at),
        notes=raid.notes,
        log_url=raid.log_url,
        signups=raid.signups,
        guests=raid.guests,
        kills=raid.kills,
        boss_logs=raid.boss_logs,
        log_seconds=raid.log_seconds,
        loot=raid.loot,
        part=len(earlier) + 1,
        continues_id=raid.continues_id,
        continued_by_id=raid.continued_by.id if raid.continued_by else None,
        earlier_kills=sorted({kill.boss for part in earlier for kill in part.kills}),
        earlier_character_ids=sorted(
            {
                signup.character_id
                for part in earlier
                for signup in part.signups
                if signup.status == SignupStatus.YES and signup.character_id is not None
            }
        ),
    )


def check_order(earlier: datetime, later: datetime) -> None:
    """The parts of a raid share the save, so they must be in order and in the same week."""
    if later <= earlier:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The continuation must be later")
    if week_start_of(earlier) != week_start_of(later):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "The continuation must be before the reset"
        )


def replace_kills(raid: Raid, bosses: set[str]) -> None:
    if unknown := bosses - set(INSTANCES[raid.instance].bosses):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, f"Unknown boss: {sorted(unknown)[0]}"
        )
    # Bosses killed in an earlier part belong to that part
    bosses = bosses - {kill.boss for part in raid.earlier_parts() for kill in part.kills}
    current = {kill.boss: kill for kill in raid.kills}
    raid.kills = [current.get(boss) or BossKill(boss=boss) for boss in sorted(bosses)]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_raid(data: RaidCreate, db: DbSession) -> RaidRead:
    raid = Raid(instance=data.instance, starts_at=to_aware(data.starts_at), notes=data.notes)
    db.add(raid)
    db.commit()
    return read_raid(db, raid)


@router.get("/{raid_id}")
def read_one(raid_id: int, db: DbSession) -> RaidRead:
    return raid_to_read(get_raid(db, raid_id))


@router.patch("/{raid_id}")
def update_raid(raid_id: int, data: RaidUpdate, db: DbSession) -> RaidRead:
    raid = get_raid(db, raid_id)
    if data.starts_at is not None:
        starts_at = to_aware(data.starts_at)
        if raid.continues:
            check_order(raid.continues.starts_at, starts_at)
        if raid.continued_by:
            check_order(starts_at, raid.continued_by.starts_at)
        raid.starts_at = starts_at
    if data.notes is not None:
        raid.notes = data.notes
    if "log_url" in data.model_fields_set:  # null means "remove", missing means "keep"
        log_url = str(data.log_url) if data.log_url else None
        if log_url != raid.log_url:  # what was read from the old log no longer applies
            raid.log_url, raid.log_seconds, raid.boss_logs = log_url, None, []
    db.commit()
    return read_raid(db, raid)


@router.post("/{raid_id}/continue", status_code=status.HTTP_201_CREATED)
def continue_raid(raid_id: int, data: RaidContinue, db: DbSession) -> RaidRead:
    """Save what died so far and create the raid of the next day. People sign up again."""
    raid = get_raid(db, raid_id)
    if raid.continued_by:
        raise HTTPException(status.HTTP_409_CONFLICT, "This raid already has a continuation")
    starts_at = to_aware(data.starts_at)
    check_order(raid.starts_at, starts_at)
    replace_kills(raid, data.bosses)
    following = Raid(instance=raid.instance, starts_at=starts_at, notes=raid.notes, continues=raid)
    db.add(following)
    db.commit()
    return read_raid(db, following)


@router.delete(
    "/{raid_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_admin)],
)
def delete_raid(raid_id: int, db: DbSession) -> None:
    db.delete(get_raid(db, raid_id))
    db.commit()


def save_answer(db: Session, raid_id: int, player_id: int, **answer) -> None:
    # Upsert: a double tap on the button cannot create two answers
    db.execute(
        insert(Signup)
        .values(raid_id=raid_id, player_id=player_id, **answer)
        .on_conflict_do_update(index_elements=["raid_id", "player_id"], set_=answer)
    )


@router.put("/{raid_id}/signups/{player_id}")
def set_signup(raid_id: int, player_id: int, data: SignupWrite, db: DbSession) -> RaidRead:
    """Create or change the answer of a player."""
    raid, player = get_raid(db, raid_id), get_player(db, player_id)
    character_id, role = None, None
    if data.status != SignupStatus.NO:
        if data.character_id is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Choose a character")
        character = get_character(db, data.character_id)
        if character.player_id != player.id:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, "That character belongs to someone else"
            )
        character_id, role = character.id, data.role or character.role

    save_answer(db, raid.id, player.id, status=data.status, character_id=character_id, role=role)
    db.commit()
    return read_raid(db, raid)


@router.delete("/{raid_id}/signups/{player_id}")
def delete_signup(raid_id: int, player_id: int, db: DbSession) -> RaidRead:
    raid = get_raid(db, raid_id)
    signup = db.scalar(
        select(Signup).where(Signup.raid_id == raid_id, Signup.player_id == player_id)
    )
    if signup:
        db.delete(signup)
        db.commit()
    return read_raid(db, raid)


@router.post("/{raid_id}/guests", status_code=status.HTTP_201_CREATED)
def add_guest(raid_id: int, data: GuestWrite, db: DbSession) -> RaidRead:
    raid = get_raid(db, raid_id)
    db.add(Guest(raid_id=raid.id, name=data.name, role=data.role, wow_class=data.wow_class))
    db.commit()
    return read_raid(db, raid)


@router.delete("/{raid_id}/guests/{guest_id}")
def delete_guest(raid_id: int, guest_id: int, db: DbSession) -> RaidRead:
    raid = get_raid(db, raid_id)
    guest = db.get(Guest, guest_id)
    if guest and guest.raid_id == raid.id:
        db.delete(guest)
        db.commit()
    return read_raid(db, raid)


@router.put("/{raid_id}/kills")
def set_kills(raid_id: int, data: KillsWrite, db: DbSession) -> RaidRead:
    """Replace the list of bosses killed. The saves of the week follow from it."""
    raid = get_raid(db, raid_id)
    replace_kills(raid, data.bosses)
    db.commit()
    return read_raid(db, raid)


@router.post("/{raid_id}/log/preview")
def preview_log(raid_id: int, data: LogRead, db: DbSession) -> LogPreview:
    """Read a log and compare it with the raid, without saving anything."""
    raid = get_raid(db, raid_id)
    if not is_configured():
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Reading logs is not configured")
    characters = db.scalars(select(Character).where(~Character.is_archived)).all()
    try:
        match = match_log(raid, fetch_fights(str(data.url)), list(characters))
    except LogError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)) from error

    guests = {normalize_name(guest.name) for guest in raid.guests}
    classes = {item.value for item in WowClass}
    return LogPreview(
        bosses=[BossLogItem.model_validate(boss) for boss in match.bosses],
        seconds=match.seconds,
        character_ids=[character.id for character in match.characters],
        absent_character_ids=[character.id for character in match.absent],
        outsiders=[
            LogPlayerRead(
                name=player.name,
                wow_class=player.wow_class if player.wow_class in classes else None,
            )
            for player in match.outsiders
            if normalize_name(player.name) not in guests
        ],
    )


@router.post("/{raid_id}/log/apply")
def apply_log(raid_id: int, data: LogApply, db: DbSession) -> RaidRead:
    """Save what was confirmed from the preview, all at once or nothing."""
    raid = get_raid(db, raid_id)
    if unknown := {item.boss for item in data.bosses} - set(INSTANCES[raid.instance].bosses):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, f"Unknown boss: {sorted(unknown)[0]}"
        )
    raid.log_url, raid.log_seconds = str(data.url), data.seconds
    # Bosses are added, never removed: a night can be split into several logs
    dead = {item.boss for item in data.bosses if item.kill_seconds is not None}
    replace_kills(raid, {kill.boss for kill in raid.kills} | dead)
    current = {log.boss: log for log in raid.boss_logs}
    for boss, item in {item.boss: item for item in data.bosses}.items():
        log = current.get(boss)
        if log is None:
            log = BossLog(boss=boss)
            raid.boss_logs.append(log)
        log.wipes = item.wipes
        log.kill_seconds = item.kill_seconds
        log.best_percent = item.best_percent

    signups = {signup.player_id: signup for signup in raid.signups}
    characters = db.scalars(select(Character).where(Character.id.in_(data.character_ids))).all()
    for character in characters:
        previous = signups.get(character.player_id)
        keeps_role = previous is not None and previous.character_id == character.id
        save_answer(
            db,
            raid.id,
            character.player_id,
            status=SignupStatus.YES,
            character_id=character.id,
            role=previous.role if keeps_role else character.role,
        )
    db.execute(
        delete(Signup).where(
            Signup.raid_id == raid.id,
            Signup.character_id.in_(data.remove_character_ids - data.character_ids),
        )
    )
    db.add_all(
        Guest(raid_id=raid.id, name=guest.name, role=guest.role, wow_class=guest.wow_class)
        for guest in data.guests
    )
    db.commit()
    return read_raid(db, raid)


@router.post("/{raid_id}/loot/gargul")
def import_loot(raid_id: int, data: LootImport, db: DbSession) -> LootImportResult:
    raid = get_raid(db, raid_id)
    try:
        awards = parse_export(data.export)
    except InvalidExportError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)) from error

    first, last = raid.starts_at - LOOT_BEFORE, raid.starts_at + LOOT_AFTER
    from_this_raid = [award for award in awards if first <= award.awarded_at <= last]
    known = {award.checksum for award in raid.loot}
    added = 0
    for award in from_this_raid:
        if award.checksum in known:
            continue
        known.add(award.checksum)
        db.add(
            LootAward(
                raid_id=raid.id,
                checksum=award.checksum,
                item_id=award.item_id,
                item_name=award.item_name,
                awarded_to=award.awarded_to,
                is_offspec=award.is_offspec,
                awarded_at=award.awarded_at,
            )
        )
        added += 1
    db.commit()
    return LootImportResult(
        added=added,
        already_there=len(from_this_raid) - added,
        outside_raid=len(awards) - len(from_this_raid),
    )


@router.delete("/{raid_id}/loot")
def clear_loot(raid_id: int, db: DbSession) -> RaidRead:
    """Remove the imported loot, for example after importing the wrong export."""
    raid = get_raid(db, raid_id)
    raid.loot = []
    db.commit()
    return read_raid(db, raid)
