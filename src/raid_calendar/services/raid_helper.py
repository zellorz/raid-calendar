"""Keep our raids and the events of Raid-Helper, in Discord, saying the same.

Each raid has its own channel, with its event inside.

The website is the one that creates raids. Answers can come from both sides, so we remember what
Discord said last time: comparing it with what it says now tells which side has changed.
"""

import logging
import time
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from threading import Lock

import httpx
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from raid_calendar.core.config import settings
from raid_calendar.core.db import SessionLocal
from raid_calendar.core.instances import INSTANCES
from raid_calendar.models import (
    Character,
    CharacterSheet,
    DiscordSignup,
    Player,
    Raid,
    Role,
    Signup,
    SignupStatus,
    WowClass,
)
from raid_calendar.models.raid import GONE_AFTER
from raid_calendar.services import discord
from raid_calendar.services.discord import DiscordError, TooManyChangesError
from raid_calendar.services.sheets import can_raid

logger = logging.getLogger("uvicorn.error")

API = "https://raid-helper.xyz/api/v4"
TEMPLATE = "wowforever"
CHECK_EVERY = timedelta(seconds=60)
REST = timedelta(minutes=5)  # after an error, to not insist
PAUSE = 0.3  # seconds between changes, to be gentle with their limits
SETTLE = 2  # seconds for Raid-Helper to notice a new channel
AGAIN_AFTER = timedelta(minutes=10)  # to not fill Discord with events if something is wrong

# Class in the game, role, and how the template calls it. The first of each role is the default.
# Two classes with the same spec: the template adds a number to the second one
SPECS: list[tuple[WowClass, Role, str, str]] = [
    (WowClass.WARRIOR, Role.TANK, "Tank", "Protection"),
    (WowClass.WARRIOR, Role.DPS, "Melee", "Fury"),
    (WowClass.WARRIOR, Role.DPS, "Melee", "Arms"),
    (WowClass.PALADIN, Role.TANK, "Tank", "Protection1"),
    (WowClass.PALADIN, Role.HEALER, "Healer", "Holy1"),
    (WowClass.PALADIN, Role.DPS, "Melee", "Retribution"),
    (WowClass.DRUID, Role.TANK, "Tank", "Guardian"),
    (WowClass.DRUID, Role.HEALER, "Healer", "Restoration"),
    (WowClass.DRUID, Role.DPS, "Melee", "Feral"),
    (WowClass.DRUID, Role.DPS, "Ranged", "Balance"),
    (WowClass.SHAMAN, Role.HEALER, "Healer", "Restoration1"),
    (WowClass.SHAMAN, Role.DPS, "Melee", "Enhancement"),
    (WowClass.SHAMAN, Role.DPS, "Ranged", "Elemental"),
    (WowClass.PRIEST, Role.HEALER, "Healer", "Holy"),
    (WowClass.PRIEST, Role.HEALER, "Healer", "Discipline"),
    (WowClass.PRIEST, Role.DPS, "Ranged", "Shadow"),
    (WowClass.PRIEST, Role.DPS, "Ranged", "Smite"),
    (WowClass.ROGUE, Role.DPS, "Melee", "Combat"),
    (WowClass.ROGUE, Role.DPS, "Melee", "Assassination"),
    (WowClass.ROGUE, Role.DPS, "Melee", "Subtlety"),
    (WowClass.HUNTER, Role.DPS, "Ranged", "Marksmanship"),
    (WowClass.HUNTER, Role.DPS, "Ranged", "Beastmastery"),
    (WowClass.HUNTER, Role.DPS, "Melee", "Survival"),
    (WowClass.MAGE, Role.DPS, "Ranged", "Frost"),
    (WowClass.MAGE, Role.DPS, "Ranged", "Fire"),
    (WowClass.MAGE, Role.DPS, "Ranged", "Arcane"),
    (WowClass.WARLOCK, Role.DPS, "Ranged", "Affliction"),
    (WowClass.WARLOCK, Role.DPS, "Ranged", "Demonology"),
    (WowClass.WARLOCK, Role.DPS, "Ranged", "Destruction"),
]
BY_SPEC = {spec: (wow_class, role) for wow_class, role, _, spec in SPECS}
ROLE_CLASS = {Role.TANK: "Tank", Role.HEALER: "Healer", Role.DPS: "Melee"}
CLASS_ROLE = {
    "Tank": Role.TANK,
    "Healer": Role.HEALER,
    "Melee": Role.DPS,
    "Ranged": Role.DPS,
}
OTHER_ANSWERS = {
    "Late": SignupStatus.YES,
    "Bench": SignupStatus.MAYBE,
    "Tentative": SignupStatus.MAYBE,
    "Absence": SignupStatus.NO,
}
ANSWER_CLASS = {SignupStatus.MAYBE: "Tentative", SignupStatus.NO: "Absence"}

_working = Lock()
_announced: dict[int, datetime] = {}  # when the last event of each raid was created
_next_check = datetime.min.replace(tzinfo=UTC)


class RaidHelperError(Exception):
    """Raid-Helper did not do what we asked."""


@dataclass
class Answer:
    """What a sign-up in Discord means here."""

    status: SignupStatus
    role: Role | None
    wow_class: WowClass | None


@dataclass
class Entry:
    """One sign-up of an event, as Raid-Helper sends it."""

    id: str
    user_id: str | None
    name: str
    class_name: str
    spec_name: str | None
    entered_at: datetime


# --- Their API


def is_configured() -> bool:
    return discord.is_configured() and None not in (
        settings.raid_helper_key,
        settings.discord_user_id,
    )


def ask(method: str, path: str, body: dict | None = None) -> dict | None:
    """Send a request. None means that what we ask for does not exist."""
    headers = {"Authorization": settings.raid_helper_key or ""}
    try:
        response = httpx.request(method, API + path, json=body, headers=headers, timeout=15)
        if response.status_code == 404:
            return None
        data = response.json()
    except (httpx.HTTPError, ValueError) as error:
        raise RaidHelperError(f"{method} {path}: {error!r}") from error
    if not response.is_success or not isinstance(data, dict):
        raise RaidHelperError(f"{method} {path}: {response.status_code} {response.text[:200]}")
    if method != "GET":
        time.sleep(PAUSE)
    return data


def read_entries(data: dict) -> list[Entry]:
    event = data.get("event") or data
    if not isinstance(event.get("signUps"), list):  # never take an error for an empty event
        raise RaidHelperError(f"The answer has no sign-ups: {str(data)[:200]}")
    return [
        Entry(
            id=str(entry["id"]),
            user_id=str(entry["userId"]) if entry.get("userId") else None,
            name=str(entry.get("name") or "?")[:80],
            class_name=str(entry.get("className") or ""),
            spec_name=entry.get("specName"),
            entered_at=datetime.fromtimestamp(int(entry.get("entryTime") or 0), UTC),
        )
        for entry in event["signUps"]
    ]


# --- Translating between both


def to_answer(class_name: str, spec_name: str | None) -> Answer | None:
    """None for the answers that we don't know, which are left alone."""
    wow_class, role = BY_SPEC.get(spec_name or "", (None, None))
    if class_name in CLASS_ROLE:
        return Answer(SignupStatus.YES, CLASS_ROLE[class_name], wow_class)
    if class_name in OTHER_ANSWERS:
        return Answer(OTHER_ANSWERS[class_name], role, wow_class)
    return None


def to_spec(
    wow_class: WowClass | None, role: Role | None, talents: str = ""
) -> tuple[str, str | None]:
    """The button and the spec in Discord. The talents choose between several of the same role."""
    options = [(r, name, spec) for c, r, name, spec in SPECS if c == wow_class]
    # Someone flex shows in Discord with the talents of today
    same_role = [option for option in options if option[0] == role] or (
        options if role in (Role.FLEX, None) else []
    )
    if not same_role:  # a guest without class, or a class in a role that isn't its own
        name = ROLE_CLASS.get(role, "Melee")
        return name, next(spec for _, _, option, spec in SPECS if option == name)
    talents = talents.lower().replace(" ", "")
    for _, name, spec in same_role:
        if talents and talents.startswith(spec.lower().rstrip("1")):
            return name, spec
    return same_role[0][1], same_role[0][2]


def describe(raid: Raid) -> dict[str, str]:
    """Title and text of the event. Up to 19 characters, Raid-Helper writes the title with big
    letters: "Barrow Deeps part 2" is just that, so no comma and in English."""
    title = INSTANCES[raid.instance].name
    progress = ""
    if earlier := raid.earlier_parts():
        title += f" part {len(earlier) + 1}"
        dead = {kill.boss for part in earlier for kill in part.kills}
        bosses = INSTANCES[raid.instance].bosses
        left = ", ".join(boss for boss in bosses if boss not in dead)
        progress = f"💀 **{len(dead)}/{len(bosses)} bosses**\nQuedan: {left}"
    link = f"{settings.site_url}/raid/{raid.id}" if settings.site_url else ""
    return {"title": title, "description": "\n\n".join(filter(None, [progress, raid.notes, link]))}


# --- Synchronizing


def can_announce(raid: Raid) -> bool:
    last = _announced.get(raid.id)
    return last is None or datetime.now(UTC) - last > AGAIN_AFTER


def sync_channel(db: Session, raid: Raid) -> dict | None:
    """Create or rename the channel. If someone deleted it, it comes back. None: not now."""
    name = discord.channel_name(raid)
    channel = None
    if raid.discord_channel_id:
        channel = discord.ask("GET", f"/channels/{raid.discord_channel_id}")
    if channel is None:
        if not can_announce(raid):
            return None
        if raid.discord_event_id:  # it was in the channel that is gone
            ask("DELETE", f"/events/{raid.discord_event_id}")
        channel = discord.create_channel(name, discord.category_of(raid))
        raid.discord_channel_id = str(channel["id"])
        forget_event(raid)
        db.commit()
        time.sleep(SETTLE)
    elif channel.get("name") != name:
        try:
            discord.ask("PATCH", f"/channels/{raid.discord_channel_id}", {"name": name})
        except TooManyChangesError:  # the next visit tries again
            logger.info("The channel of raid %s will get its new name later", raid.id)
    return channel


def forget_event(raid: Raid) -> None:
    """A new event starts empty: the answers that are here go to it, as if it was the first one."""
    raid.discord_event_id = raid.discord_details = None
    raid.discord_signups = []


def sync_event(db: Session, raid: Raid) -> None:
    """Create or edit the event."""
    start = int(raid.starts_at.timestamp())
    details = describe(raid)
    summary = f"{start} {details['title']} {details['description']}"
    if raid.discord_event_id is None:
        creator = db.get(Player, raid.created_by_id) if raid.created_by_id else None
        data = ask(
            "POST",
            f"/servers/{settings.discord_server_id}/channels/{raid.discord_channel_id}/event",
            {
                "leaderId": (creator and creator.discord_id) or settings.discord_user_id,
                "templateId": TEMPLATE,
                "date": str(start),
                "time": str(start),
                **details,
            },
        )
        event_id = ((data or {}).get("event") or data or {}).get("id")
        if not event_id:
            raise RaidHelperError(f"The event was not created: {str(data)[:200]}")
        raid.discord_event_id, raid.discord_details = str(event_id), summary
        db.commit()
        _announced[raid.id] = datetime.now(UTC)
    elif raid.discord_details != summary:
        ask("PATCH", f"/events/{raid.discord_event_id}", {"startTime": start, **details})
        raid.discord_details = summary
        db.commit()


def sync_raid(db: Session, raid: Raid) -> dict | None:
    """Returns its channel."""
    now = datetime.now(UTC)
    channel = sync_channel(db, raid)
    if channel is None:
        return None
    is_new = raid.discord_event_id is None
    sync_event(db, raid)
    data = ask("GET", f"/events/{raid.discord_event_id}")
    if data is None:
        if is_new or not can_announce(raid):
            return channel
        # Someone deleted it in Discord: it comes back, with the answers that are here
        forget_event(raid)
        sync_event(db, raid)
        data = ask("GET", f"/events/{raid.discord_event_id}")
        if data is None:
            return channel
    entries = read_entries(data)
    rows = {row.signup_id: row for row in raid.discord_signups}
    fakes = {row.signup_id for row in raid.discord_signups if row.user_id is None}
    users = {entry.user_id: entry for entry in entries if entry.user_id and entry.id not in fakes}
    known = {row.user_id: row for row in rows.values() if row.user_id}
    players = {
        player.discord_id: player
        for player in db.scalars(select(Player).where(Player.discord_id.is_not(None)))
    }

    for user_id in users.keys() | known.keys() | players.keys():
        sync_user(
            db, raid, now, user_id, users.get(user_id), known.get(user_id), players.get(user_id)
        )
        db.commit()
    sync_without_discord(db, raid, now, {entry.id for entry in entries})
    return channel


def sync_user(
    db: Session,
    raid: Raid,
    now: datetime,
    user_id: str,
    entry: Entry | None,
    row: DiscordSignup | None,
    player: Player | None,
) -> None:
    """Bring together the two answers of a person who has Discord."""
    signup = player and db.scalar(
        select(Signup).where(Signup.raid_id == raid.id, Signup.player_id == player.id)
    )
    answer = entry and to_answer(entry.class_name, entry.spec_name)
    if player is None:  # we only show it
        if entry:
            remember(raid, row, entry, now, player=None)
        elif row:
            raid.discord_signups.remove(row)
        return

    # Before the first time, there is nothing to compare with
    seen = row if row and row.player_id == player.id else None
    web_changed = signup is not None and (seen is None or signup.updated_at > seen.synced_at)
    if entry is None:
        if seen and signup and not web_changed:  # removed in Discord
            db.delete(signup)
            signup = None
        if signup:
            push(db, raid, now, player, signup, row)
        elif row:
            raid.discord_signups.remove(row)
        return

    discord_changed = seen is None or (seen.class_name, seen.spec_name) != (
        entry.class_name,
        entry.spec_name,
    )
    if signup and answer and says_the_same(signup, answer):
        remember(raid, row, entry, now, player)
    elif discord_changed and (not web_changed or entry.entered_at >= signup.updated_at):
        copied = answer is not None and copy_answer(db, raid, now, player, signup, answer)
        remember(raid, row, entry, now, player if copied else None)
    elif web_changed:
        push(db, raid, now, player, signup, row)
    elif signup is None:  # removed in the website
        ask("DELETE", f"/events/{raid.discord_event_id}/signups/{entry.id}")
        raid.discord_signups.remove(row)


def says_the_same(signup: Signup, answer: Answer) -> bool:
    if signup.status != answer.status:
        return False
    if answer.status != SignupStatus.YES:
        return True
    same_role = answer.role is None or signup.role in (answer.role, Role.FLEX)
    same_class = answer.wow_class is None or signup.character.wow_class == answer.wow_class
    return same_role and same_class


def copy_answer(
    db: Session, raid: Raid, now: datetime, player: Player, signup: Signup | None, answer: Answer
) -> bool:
    """Write here what someone answered in Discord. False if they have no characters to bring."""
    character, role = None, None
    if answer.status != SignupStatus.NO:
        current = signup.character if signup else None
        character = choose_character(db, player, current, answer)
        if character is None:
            return False
        role = answer.role or (signup and signup.role) or character.role
    if signup is None:
        signup = Signup(raid_id=raid.id, player_id=player.id)
        db.add(signup)
    signup.status, signup.character, signup.role = answer.status, character, role
    signup.updated_at = now
    return True


def choose_character(
    db: Session, player: Player, current: Character | None, answer: Answer
) -> Character | None:
    """In Discord people choose a spec, not a character: take the one it fits best."""
    options = [c for c in player.characters if not c.is_archived and can_raid(db, c)]

    def fit(character: Character) -> tuple[bool, bool, bool]:
        return (
            character.wow_class == answer.wow_class,
            character is current,
            character.role == answer.role,
        )

    return max(options, key=fit, default=None)


def push(
    db: Session,
    raid: Raid,
    now: datetime,
    player: Player,
    signup: Signup,
    row: DiscordSignup | None,
) -> None:
    """Answer in Discord for someone who answered here. It replaces their earlier answer."""
    name, class_name, spec = place(db, signup, player.name)
    data = ask(
        "POST",
        f"/events/{raid.discord_event_id}/signups",
        {"userId": player.discord_id, "name": name, "className": class_name}
        | ({"specName": spec} if spec else {}),
    )
    found = [entry for entry in read_entries(data or {}) if entry.user_id == player.discord_id]
    if not found:
        raise RaidHelperError(f"The sign-up of player {player.id} is not in the event")
    remember(raid, row, found[-1], now, player)


def place(db: Session, signup: Signup, nick: str) -> tuple[str, str, str | None]:
    """Name, button and spec in Discord for an answer given here."""
    character = signup.character
    name = character.name if character else nick
    if signup.status != SignupStatus.YES or character is None:
        return name, ANSWER_CLASS.get(signup.status, "Tentative"), None
    sheet = db.get(CharacterSheet, character.id)
    talents = ((sheet.data if sheet else None) or {}).get("spec") or ""
    return name, *to_spec(character.wow_class, signup.role, talents)


def remember(
    raid: Raid, row: DiscordSignup | None, entry: Entry, now: datetime, player: Player | None
) -> None:
    if row is None or row not in raid.discord_signups:
        row = DiscordSignup(user_id=entry.user_id)
        raid.discord_signups.append(row)
    row.signup_id, row.name = entry.id, entry.name
    row.class_name, row.spec_name = entry.class_name, entry.spec_name
    row.player_id = player.id if player else None
    row.synced_at = now


def sync_without_discord(db: Session, raid: Raid, now: datetime, present: set[str]) -> None:
    """Add to the event, only by name, the guests and whoever has not said who they are in Discord.
    Nobody can answer for them there, so what the website says always wins."""
    wanted: dict[tuple[str, int], tuple[str, str, str | None]] = {}
    signups = db.scalars(select(Signup).where(Signup.raid_id == raid.id))
    for signup in signups:
        if signup.player.discord_id is None:
            wanted["player", signup.player_id] = place(db, signup, signup.player.name)
    for guest in raid.guests:
        wanted["guest", guest.id] = (guest.name, *to_spec(guest.wow_class, guest.role))

    path = f"/events/{raid.discord_event_id}/signups"
    for row in [row for row in raid.discord_signups if row.user_id is None]:
        key = ("player", row.player_id) if row.player_id else ("guest", row.guest_id)
        is_there = row.signup_id in present
        if is_there and wanted.get(key) == (row.name, row.class_name, row.spec_name):
            del wanted[key]
            continue
        if is_there:
            ask("DELETE", f"{path}/{row.signup_id}")
        raid.discord_signups.remove(row)
        db.commit()

    for (kind, owner_id), (name, class_name, spec) in wanted.items():
        body = {"isFake": True, "name": name, "className": class_name}
        data = ask("POST", path, body | ({"specName": spec} if spec else {}))
        entries = read_entries(data or {})
        added = [entry for entry in entries if entry.id not in present and entry.name == name]
        if not added:
            raise RaidHelperError(f"The {kind} {owner_id} is not in the event")
        raid.discord_signups.append(
            DiscordSignup(
                signup_id=added[-1].id,
                name=name,
                class_name=class_name,
                spec_name=spec,
                synced_at=now,
                player_id=owner_id if kind == "player" else None,
                guest_id=owner_id if kind == "guest" else None,
            )
        )
        present = present | {entry.id for entry in entries}
        db.commit()


# --- When to do it. All of it runs after answering, so nobody waits for Discord


def sync_upcoming(db: Session, only: int | None = None) -> None:
    """Only the raids to come: once one starts, nothing done in Discord can change it here."""
    query = (
        select(Raid)
        .where(Raid.starts_at > datetime.now(UTC), Raid.log_url.is_(None), ~Raid.is_retired)
        .order_by(Raid.starts_at)
    )
    if only is not None:
        query = query.where(Raid.id == only)
    channels, failure = [], None
    for raid in db.scalars(query).all():
        try:
            if channel := sync_raid(db, raid):
                channels.append((raid, channel))
        except (DiscordError, RaidHelperError) as error:  # the others still get their turn
            db.rollback()
            failure = failure or error
    if failure:
        raise failure
    if only is None:
        discord.sort_channels(channels)


def clean_up(db: Session) -> None:
    """Delete the channels of the raids from days ago, done or not, and of the dates that did not
    go ahead."""
    now = datetime.now(UTC)
    query = select(Raid).where(
        Raid.discord_channel_id.is_not(None), or_(Raid.starts_at < now, Raid.is_retired)
    )
    for raid in db.scalars(query).all():
        if not (raid.was_skipped or raid.is_retired or raid.starts_at < now - GONE_AFTER):
            continue
        delete_channel(raid.discord_channel_id, raid.discord_event_id)
        raid.discord_channel_id = raid.discord_event_id = raid.discord_details = None
        _announced.pop(raid.id, None)  # if it comes back, it does not have to wait
        db.commit()


def delete_channel(channel_id: str, event_id: str | None) -> None:
    """The channel with its event. If either is already gone, better."""
    discord.ask("DELETE", f"/channels/{channel_id}")
    if event_id:
        try:
            ask("DELETE", f"/events/{event_id}")
        except RaidHelperError as error:  # nobody sees it without its channel
            logger.info("Raid-Helper still has the event %s: %s", event_id, error)


def refresh(raid_id: int | None = None) -> None:
    """After a change in the website, its raid. When someone visits, all if some time has passed."""
    global _next_check
    is_visit = raid_id is None
    if not is_configured() or (is_visit and datetime.now(UTC) < _next_check):
        return
    if not _working.acquire(blocking=not is_visit):
        return
    try:
        with SessionLocal() as db:
            if is_visit:
                clean_up(db)
            sync_upcoming(db, raid_id)
        if is_visit:
            _next_check = datetime.now(UTC) + CHECK_EVERY
    except (DiscordError, RaidHelperError) as error:
        # Whatever is left is done in the next visit
        logger.warning("Discord is not up to date: %s", error)
        _next_check = datetime.now(UTC) + REST
    except Exception:
        logger.exception("Could not synchronize with Raid-Helper")
        _next_check = datetime.now(UTC) + REST
    finally:
        _working.release()


def refresh_all() -> None:
    """Now, without waiting for the next check."""
    global _next_check
    _next_check = datetime.min.replace(tzinfo=UTC)
    refresh()


def forget(channel_id: str, event_id: str | None, raid_id: int) -> None:
    """For a raid that was deleted in the website."""
    _announced.pop(raid_id, None)
    if not is_configured():
        return
    try:
        delete_channel(channel_id, event_id)
    except DiscordError as error:
        logger.warning("The channel %s is still in Discord: %s", channel_id, error)
