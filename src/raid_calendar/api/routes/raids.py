from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy import delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from raid_calendar.api.deps import DbSession, IsAdmin, require_admin
from raid_calendar.api.routes.players import get_character, get_player
from raid_calendar.core import weeks
from raid_calendar.core.config import settings
from raid_calendar.core.instances import INSTANCES
from raid_calendar.core.weeks import is_past_week, night_end, week_start_of
from raid_calendar.models import (
    BossKill,
    BossPull,
    Character,
    Guest,
    LootAward,
    Player,
    Raid,
    Role,
    Signup,
    SignupStatus,
    WowClass,
)
from raid_calendar.models.specs import SPOT_ROLE, spec_for, spec_of
from raid_calendar.schemas.raid import (
    BossLogItem,
    DiscordAnswer,
    GuestWrite,
    ItemRead,
    KillsWrite,
    LogApply,
    LogMember,
    LogMemberPreview,
    LogPreview,
    LogRead,
    LootImport,
    LootImportResult,
    OutingAdopt,
    PullItem,
    RaidContinue,
    RaidCreate,
    RaidRead,
    RaidUpdate,
    RoleWrite,
    SignupWrite,
)
from raid_calendar.services import answers, options, outings, raid_helper
from raid_calendar.services.gargul import InvalidExportError, parse_export
from raid_calendar.services.items import read_items
from raid_calendar.services.log_import import (
    add_pulls,
    link_bosses,
    match_log,
    save_pulls,
    summarize,
)
from raid_calendar.services.progress import get_records
from raid_calendar.services.proposals import bring_back, keep_proposal
from raid_calendar.services.sheets import can_raid
from raid_calendar.services.warcraft_logs import (
    LogError,
    fetch_fights,
    fetch_roles,
    is_configured,
    normalize_name,
    report_code,
    report_url,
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


def tell_discord(raid_id: int, background: BackgroundTasks) -> None:
    """For the routes that change something that also shows in Discord."""
    background.add_task(raid_helper.refresh, raid_id)


TellDiscord = Depends(tell_discord)


def keep_history(raid_id: int, db: DbSession, admin: IsAdmin) -> None:
    """For the routes that change what happened. With a log, or after the reset, the raid is
    history: only the admin."""
    if not admin and get_raid(db, raid_id).is_closed:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This raid is closed")


KeepHistory = Depends(keep_history)


def to_aware(local: datetime) -> datetime:
    """Attach the group's time zone to a time typed in the form."""
    return local.replace(tzinfo=ZoneInfo(settings.timezone))


def read_raid(db: Session, raid: Raid) -> RaidRead:
    db.refresh(raid)  # reload it with the rows that were just changed
    return raid_to_read(raid)


def discord_answers(raid: Raid) -> list[DiscordAnswer]:
    """The answers given in Discord by people who are not in the raid here."""
    if not raid.discord_signups:
        return []
    here = {signup.player.discord_id for signup in raid.signups if signup.player}
    found = [
        (row.name, raid_helper.to_answer(row.class_name, row.spec_name), row.entered_at)
        for row in raid.discord_signups
        if row.user_id is not None and row.user_id not in here
    ]
    return [
        DiscordAnswer(
            name=name,
            status=answer.status,
            role=answer.role,
            spot=answer.spot,
            wow_class=answer.wow_class,
            created_at=moment,
        )
        for name, answer, moment in found
        if answer
    ]


def discord_url(raid: Raid) -> str | None:
    if not raid.discord_event_id or not raid_helper.is_configured():
        return None
    place = f"{settings.discord_server_id}/{raid.discord_channel_id}/{raid.discord_event_id}"
    return f"https://discord.com/channels/{place}"


def raid_to_read(raid: Raid) -> RaidRead:
    # Some fields are calculated, so they are passed next to the stored ones
    earlier = raid.earlier_parts()
    return RaidRead(
        id=raid.id,
        instance=raid.instance,
        starts_at=raid.starts_at,
        week=week_start_of(raid.starts_at),
        notes=raid.notes,
        created_by_id=raid.created_by_id,
        log_url=raid.log_url,
        log_urls=[report_url(code) for code in dict.fromkeys(p.report for p in raid.pulls)]
        or [url for url in [raid.log_url] if url],
        signups=raid.signups,
        guests=raid.guests,
        # The log says who came
        discord_answers=[] if raid.was_logged else discord_answers(raid),
        discord_url=discord_url(raid),
        was_skipped=raid.was_skipped,
        was_proposed=raid.proposal is not None,
        is_retired=raid.is_retired,
        is_finished=raid.is_finished,
        is_live=raid.is_live,
        is_closed=raid.is_closed,
        kills=raid.kills,
        boss_logs=raid.boss_logs,
        performances=raid.performances,
        boss_links=link_bosses(raid),
        log_seconds=raid.log_seconds,
        deaths=raid.deaths,
        loot=raid.loot,
        looks=raid.looks,
        part=len(earlier) + 1,
        continues_id=raid.continues_id,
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


def read_options(db: Session, raids: list[Raid], background: BackgroundTasks) -> list[RaidRead]:
    for raid in raids:
        tell_discord(raid.id, background)
    return [read_raid(db, raid) for raid in raids]


def settle(db: Session, raid: Raid, was_complete: bool, background: BackgroundTasks) -> None:
    """After a change in what died: the other dates of the week go on from there. If nothing is
    left they are not needed. Only the first time, because the admin can bring one back."""
    if was_complete:
        db.flush()
        options.arrange(db, raid.instance, raid.starts_at)
    elif options.settle(db, raid):
        background.add_task(raid_helper.refresh_all)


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
def create_raids(
    data: RaidCreate, db: DbSession, background: BackgroundTasks, admin: IsAdmin
) -> list[RaidRead]:
    """The admin can also create one in the past, to repair something or for an old log."""
    if data.player_id is not None:
        get_player(db, data.player_id)
    dates = [to_aware(date) for date in data.dates]
    if not admin and any(night_end(date) <= weeks.utc_now() for date in dates):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "That day has passed")
    raids = options.add_options(db, data.instance, dates, data.notes, data.player_id)
    db.commit()
    return read_options(db, raids, background)


@router.post("/from-log", dependencies=[Depends(require_admin)])
def create_from_log(data: OutingAdopt, db: DbSession, background: BackgroundTasks) -> RaidRead:
    """Something from the timeline that was a raid of the group, although few came."""
    raid = outings.adopt(db, data.report, data.instance, data.starts_at)
    if raid is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Raid not found")
    db.commit()
    background.add_task(raid_helper.refresh_all)
    return read_raid(db, raid)


@router.get("/{raid_id}")
def read_one(raid_id: int, db: DbSession) -> RaidRead:
    return raid_to_read(get_raid(db, raid_id))


@router.get("/{raid_id}/records")
def read_records(raid_id: int, db: DbSession) -> dict[str, int]:
    """Boss -> best time that the group had before this raid, in seconds."""
    return get_records(db, get_raid(db, raid_id))


@router.patch("/{raid_id}", dependencies=[KeepHistory, TellDiscord])
def update_raid(raid_id: int, data: RaidUpdate, db: DbSession) -> RaidRead:
    raid = get_raid(db, raid_id)
    before = raid.starts_at
    if data.starts_at is not None:
        starts_at = to_aware(data.starts_at)
        if raid.was_done and raid.continues:
            check_order(raid.continues.starts_at, starts_at)
        for following in raid.continuations:
            if following.was_done:
                check_order(starts_at, following.starts_at)
        raid.starts_at = starts_at
    if data.notes is not None:
        raid.notes = data.notes
    if "log_url" in data.model_fields_set:  # null means "remove", missing means "keep"
        log_url = str(data.log_url) if data.log_url else None
        if log_url is not None:
            keep_proposal(raid)
        if log_url != raid.log_url:  # what was read from the old log no longer applies
            raid.log_url, raid.log_seconds = log_url, None
            raid.was_logged = raid.was_logged or log_url is not None
            raid.boss_logs, raid.pulls, raid.performances = [], [], []
            raid.performances_at, raid.deaths = None, None
    db.flush()
    for moment in (before, raid.starts_at):  # it can have moved to another week
        options.arrange(db, raid.instance, moment)
    db.commit()
    return read_raid(db, raid)


@router.post("/{raid_id}/continue", status_code=status.HTTP_201_CREATED)
def continue_raid(
    raid_id: int, data: RaidContinue, db: DbSession, background: BackgroundTasks
) -> list[RaidRead]:
    """Save what died so far and create the dates to go on. People sign up for each one."""
    raid = get_raid(db, raid_id)
    if is_past_week(raid.starts_at):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "That week is over")
    dates = [to_aware(date) for date in data.dates]
    for date in dates:
        check_order(raid.starts_at, date)
    if data.player_id is not None:
        get_player(db, data.player_id)
    keep_proposal(raid)
    # What the log saw stays, whatever the form says
    seen = {kill.boss for kill in raid.kills} if raid.was_logged else set()
    replace_kills(raid, data.bosses | seen)
    db.flush()
    raids = options.add_options(db, raid.instance, dates, raid.notes, data.player_id)
    db.commit()
    return read_options(db, raids, background)


@router.post("/{raid_id}/close")
def close_raid(raid_id: int, db: DbSession, background: BackgroundTasks) -> RaidRead:
    """Nobody is going to pull anything else tonight, so there is no need to wait. If someone does,
    it is added anyway."""
    raid = get_raid(db, raid_id)
    if raid.is_live:
        outings.close(db, raid)
        db.commit()
        background.add_task(raid_helper.refresh_all)
    return read_raid(db, raid)


@router.post(
    "/{raid_id}/finish",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_admin)],
)
def finish_raid(raid_id: int, db: DbSession, background: BackgroundTasks) -> None:
    """Enough for this week, even with bosses alive: the dates that are left go away."""
    raid = get_raid(db, raid_id)
    if not options.finish(db, raid):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Nobody has gone yet")
    background.add_task(raid_helper.refresh_all)
    db.commit()


@router.delete(
    "/{raid_id}/finish",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_admin)],
)
def reopen_raid(raid_id: int, db: DbSession, background: BackgroundTasks) -> None:
    """The group goes on after all: the dates still to come are back."""
    back = options.reopen(db, get_raid(db, raid_id))
    db.commit()
    for raid in back:
        tell_discord(raid.id, background)


@router.post("/{raid_id}/restore", dependencies=[Depends(require_admin), TellDiscord])
def restore_raid(raid_id: int, db: DbSession) -> RaidRead:
    """Bring back a date that had gone away."""
    raid = get_raid(db, raid_id)
    options.restore(db, raid)
    db.commit()
    return read_raid(db, raid)


@router.delete(
    "/{raid_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_admin)],
)
def delete_raid(raid_id: int, db: DbSession, background: BackgroundTasks) -> None:
    """A raid that was proposed goes back to that, and only a proposal is deleted for good."""
    raid = get_raid(db, raid_id)
    if raid.was_done and raid.proposal is not None:
        moment = raid.starts_at
        outings.reject(db, raid)
        bring_back(db, raid)
        options.arrange(db, raid.instance, moment)
        db.commit()
        background.add_task(raid_helper.refresh_all)
        return
    if raid.discord_channel_id:
        background.add_task(
            raid_helper.forget, raid.discord_channel_id, raid.discord_event_id, raid.id
        )
    outings.reject(db, raid)
    instance, moment = raid.instance, raid.starts_at
    db.delete(raid)
    db.flush()
    db.expire_all()
    options.arrange(db, instance, moment)
    db.commit()


def save_answer(db: Session, raid_id: int, player_id: int, **answer) -> None:
    answer["updated_at"] = datetime.now(UTC)
    # Upsert: a double tap on the button cannot create two answers
    db.execute(
        insert(Signup)
        .values(raid_id=raid_id, player_id=player_id, **answer)
        .on_conflict_do_update(index_elements=["raid_id", "player_id"], set_=answer)
    )


@router.put("/{raid_id}/signups/{player_id}", dependencies=[KeepHistory, TellDiscord])
def set_signup(raid_id: int, player_id: int, data: SignupWrite, db: DbSession) -> RaidRead:
    """Create or change the answer of a player."""
    raid, player = get_raid(db, raid_id), get_player(db, player_id)
    character = None
    if data.character_id is not None and data.status != SignupStatus.NO:
        character = get_character(db, data.character_id)
        if character.player_id != player.id:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, "That character belongs to someone else"
            )
        if not can_raid(db, character):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Only level 60 can raid")
    answer = answers.fill(db, raid, player, data.status, data.spot, character)
    if answer is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Nobody of yours can go there")
    if data.role is not None and character is not None and data.role != answer["role"]:
        # Whoever knows better: the admin, correcting a raid
        spec = spec_of(character.wow_class, data.role, answers.talents_of(db, character))
        answer |= {"role": data.role, "spec": spec}
    save_answer(db, raid.id, player.id, status=data.status, **answer)
    db.commit()
    return read_raid(db, raid)


@router.delete("/{raid_id}/signups/{player_id}", dependencies=[KeepHistory, TellDiscord])
def delete_signup(raid_id: int, player_id: int, db: DbSession) -> RaidRead:
    raid = get_raid(db, raid_id)
    signup = db.scalar(
        select(Signup).where(Signup.raid_id == raid_id, Signup.player_id == player_id)
    )
    if signup:
        db.delete(signup)
        db.commit()
    return read_raid(db, raid)


def guest_values(data: GuestWrite) -> dict:
    spec = spec_for(data.wow_class, data.spot) if data.spot else spec_of(data.wow_class, data.role)
    role = SPOT_ROLE[data.spot] if data.spot else data.role
    return {"name": data.name, "role": role, "spec": spec, "wow_class": data.wow_class}


@router.put("/{raid_id}/characters/{character_id}", dependencies=[KeepHistory])
def set_free_role(raid_id: int, character_id: int, data: RoleWrite, db: DbSession) -> RaidRead:
    """The role of someone of the guild who came and has no player."""
    raid = get_raid(db, raid_id)
    if (signup := find_free_signup(db, raid_id, character_id)) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That character is not in the raid")
    signup.role, signup.spec = data.role, None
    db.commit()
    return read_raid(db, raid)


@router.delete("/{raid_id}/characters/{character_id}", dependencies=[KeepHistory])
def remove_free(raid_id: int, character_id: int, db: DbSession) -> RaidRead:
    raid = get_raid(db, raid_id)
    if signup := find_free_signup(db, raid_id, character_id):
        db.delete(signup)
        db.commit()
    return read_raid(db, raid)


@router.post(
    "/{raid_id}/guests",
    status_code=status.HTTP_201_CREATED,
    dependencies=[KeepHistory, TellDiscord],
)
def add_guest(raid_id: int, data: GuestWrite, db: DbSession) -> RaidRead:
    raid = get_raid(db, raid_id)
    db.add(Guest(raid_id=raid.id, **guest_values(data)))
    db.commit()
    return read_raid(db, raid)


@router.put("/{raid_id}/guests/{guest_id}", dependencies=[KeepHistory, TellDiscord])
def update_guest(raid_id: int, guest_id: int, data: GuestWrite, db: DbSession) -> RaidRead:
    raid = get_raid(db, raid_id)
    guest = db.get(Guest, guest_id)
    if guest is None or guest.raid_id != raid.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Guest not found")
    if guest.name != data.name:  # the picture was of someone else
        raid.looks = [look for look in raid.looks if look.guest_id != guest.id]
    for key, value in guest_values(data).items():
        setattr(guest, key, value)
    db.commit()
    return read_raid(db, raid)


@router.delete("/{raid_id}/guests/{guest_id}", dependencies=[KeepHistory, TellDiscord])
def delete_guest(raid_id: int, guest_id: int, db: DbSession) -> RaidRead:
    raid = get_raid(db, raid_id)
    guest = db.get(Guest, guest_id)
    if guest and guest.raid_id == raid.id:
        db.delete(guest)
        db.commit()
    return read_raid(db, raid)


@router.put("/{raid_id}/kills", dependencies=[KeepHistory])
def set_kills(
    raid_id: int, data: KillsWrite, db: DbSession, background: BackgroundTasks
) -> RaidRead:
    """Replace the list of bosses killed. The saves of the week follow from it."""
    raid = get_raid(db, raid_id)
    was_complete = options.is_complete(raid)
    if data.bosses:
        keep_proposal(raid)
    replace_kills(raid, data.bosses)
    settle(db, raid, was_complete, background)
    db.commit()
    return read_raid(db, raid)


@router.post("/{raid_id}/log/preview")
def preview_log(raid_id: int, data: LogRead, db: DbSession) -> LogPreview:
    """Read a log and compare it with the raid, without saving anything."""
    raid = get_raid(db, raid_id)
    if not is_configured():
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Reading logs is not configured")
    players = db.scalars(select(Player).options(selectinload(Player.characters))).all()
    free = db.scalars(
        select(Character).where(Character.player_id.is_(None), ~Character.is_archived)
    ).all()
    try:
        match = match_log(raid, fetch_fights(str(data.url)), list(players), list(free))
        code = report_code(str(data.url))
    except LogError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)) from error

    others = [pull for pull in raid.pulls if pull.report != code]
    bosses, seconds = summarize(add_pulls(others, match.pulls))
    roles = fetch_roles(str(data.url), match.fight_ids)
    guests = {normalize_name(guest.name) for guest in raid.guests}
    classes = {item.value for item in WowClass}
    return LogPreview(
        pulls=[PullItem.model_validate(pull) for pull in match.pulls],
        is_addition=bool(others),
        bosses=[BossLogItem.model_validate(boss) for boss in bosses],
        seconds=seconds,
        members=[
            LogMemberPreview(
                name=member.log_player.name,
                wow_class=(
                    member.log_player.wow_class if member.log_player.wow_class in classes else None
                ),
                role=roles.get(member.log_player.id),
                player_id=member.player_id,
                character_id=member.character.id if member.character else None,
                is_suggestion=member.is_suggestion,
                is_guest=normalize_name(member.log_player.name) in guests,
            )
            for member in match.members
        ],
        absent_character_ids=[character.id for character in match.absent],
        has_roles=bool(roles),
    )


@router.post("/{raid_id}/log/apply")
def apply_log(
    raid_id: int, data: LogApply, db: DbSession, admin: IsAdmin, background: BackgroundTasks
) -> RaidRead:
    """Save what was confirmed from the preview, all at once or nothing."""
    raid = get_raid(db, raid_id)
    if raid.is_closed and not admin:  # anyone can add another log, but not take people out
        data.remove_character_ids = []
    if unknown := {pull.boss for pull in data.pulls} - set(INSTANCES[raid.instance].bosses):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, f"Unknown boss: {sorted(unknown)[0]}"
        )
    try:
        code = report_code(str(data.url))
    except LogError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)) from error
    was_complete = options.is_complete(raid)
    keep_proposal(raid)
    # The same log again replaces itself. A different one is added up
    others = [pull for pull in raid.pulls if pull.report != code]
    new = [BossPull(report=code, **pull.model_dump()) for pull in data.pulls]
    save_pulls(raid, add_pulls(others, new))
    raid.log_url, raid.was_logged = str(data.url), True
    apply_members(db, raid, data)
    settle(db, raid, was_complete, background)
    db.commit()
    return read_raid(db, raid)


def apply_members(db: Session, raid: Raid, data: LogApply) -> None:
    from_group = [member for member in data.members if member.player_id is not None]
    player_ids = [member.player_id for member in from_group]
    if len(player_ids) != len(set(player_ids)):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Two characters for the same person"
        )

    signups = {signup.player_id: signup for signup in raid.signups}
    for member in from_group:
        character = character_from_log(db, member)
        previous = signups.get(member.player_id)
        if previous is not None and previous.character_id == character.id and previous.role:
            role = previous.role  # what the person chose is better than what the log guesses
        else:
            role = member.role or character.role
        save_answer(
            db,
            raid.id,
            member.player_id,
            status=SignupStatus.YES,
            character_id=character.id,
            role=role,
        )
    db.execute(
        delete(Signup).where(
            Signup.raid_id == raid.id,
            Signup.character_id.in_(data.remove_character_ids),
            or_(Signup.player_id.is_(None), Signup.player_id.not_in(player_ids)),
        )
    )
    for member in data.members:
        if is_free(member):
            add_free(db, raid, member)

    guests = {normalize_name(guest.name): guest for guest in raid.guests}
    for member in data.members:
        guest = guests.get(normalize_name(member.name))
        if member.player_id is not None or is_free(member):
            if guest is not None:  # imported as a guest before we knew who it was
                raid.guests.remove(guest)
            continue
        if guest is None:
            guest = Guest(name=member.name)
            raid.guests.append(guest)
        guest.role = member.role or guest.role
        guest.wow_class = member.wow_class or guest.wow_class


def is_free(member: LogMember) -> bool:
    return member.player_id is None and member.character_id is not None


def add_free(db: Session, raid: Raid, member: LogMember) -> None:
    """Someone of the guild that nobody has claimed yet."""
    character = get_character(db, member.character_id)
    if character.player_id is not None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "That character belongs to someone"
        )
    signup = find_free_signup(db, raid.id, character.id)
    if signup is None:
        signup = Signup(raid_id=raid.id, character_id=character.id)
        db.add(signup)
    signup.status, signup.role = SignupStatus.YES, member.role or signup.role or character.role
    db.flush()


def find_free_signup(db: Session, raid_id: int, character_id: int) -> Signup | None:
    return db.scalar(
        select(Signup).where(
            Signup.raid_id == raid_id,
            Signup.character_id == character_id,
            Signup.player_id.is_(None),
        )
    )


def character_from_log(db: Session, member: LogMember) -> Character:
    """Find or create the character, taking the full name and the class from the log."""
    player = get_player(db, member.player_id)
    if member.character_id is not None:
        character = get_character(db, member.character_id)
    else:
        # It could be there already, even archived
        character = db.scalar(
            select(Character).where(func.lower(Character.name) == member.name.lower())
        ) or Character(player_id=player.id, wow_class=member.wow_class or WowClass.WARRIOR)
    if character.player_id != player.id:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "That character belongs to someone else"
        )
    character.name, character.is_archived = member.name, False
    character.wow_class = member.wow_class or character.wow_class
    character.role = character.role or member.role or Role.DPS
    db.add(character)
    try:
        db.flush()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "That name is already taken") from error
    return character


@router.get("/{raid_id}/items")
def read_loot_items(raid_id: int, db: DbSession) -> list[ItemRead]:
    """How the items of its loot are. Apart, because the new ones have to be asked to Blizzard."""
    return read_items(db, {award.item_id for award in get_raid(db, raid_id).loot})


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
        keep_proposal(raid)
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


@router.delete("/{raid_id}/loot", dependencies=[KeepHistory])
def clear_loot(raid_id: int, db: DbSession) -> RaidRead:
    """Remove the imported loot, for example after importing the wrong export."""
    raid = get_raid(db, raid_id)
    raid.loot = []
    db.commit()
    return read_raid(db, raid)
