"""The raids that our characters do, with the group or with anyone, found in the public logs.

A log says who was in each pull. Several people can record the same raid, and one log can hold
several raids, so what counts here is the outing: the same people in the same place that night.
When enough of them are ours, the outing is a raid of the group, and it becomes one here: it takes
the date that was proposed for that night or, without one, it creates its own.
"""

import logging
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from raid_calendar.core import weeks
from raid_calendar.core.instances import ENCOUNTERS, INSTANCES, Instance
from raid_calendar.models import (
    GOING,
    BossPull,
    Character,
    Guest,
    Raid,
    SeenLog,
    Signup,
    SignupStatus,
    WowClass,
)
from raid_calendar.services import options
from raid_calendar.services.guild import get_guild
from raid_calendar.services.log_import import (
    LOG_AFTER,
    LOG_BEFORE,
    add_pulls,
    find_character,
    save_pulls,
)
from raid_calendar.services.proposals import keep_proposal
from raid_calendar.services.saves import add_kill
from raid_calendar.services.warcraft_logs import (
    LogError,
    LogFight,
    LogPlayer,
    fetch_fights,
    fetch_roles,
    normalize_name,
    report_url,
)

logger = logging.getLogger("uvicorn.error")

# Of the group, in the same raid, to be a raid of the group. To count as progress it takes more, on
# purpose: see progress.py
MIN_PEOPLE = 3
RECENT = timedelta(days=7)  # older ones only show in the timeline
DAY = timedelta(days=1)
QUIET = timedelta(hours=1)  # without pulls, the raid is over
NIGHT = timedelta(hours=6)  # a longer rest inside a log is another raid


@dataclass(frozen=True)
class OutingPull:
    """A pull and the log that it comes from."""

    report: str
    fight: LogFight
    boss: str

    # The names that add_pulls() needs to find the copies
    @property
    def started_at(self) -> datetime:
        return self.fight.started_at

    @property
    def ended_at(self) -> datetime:
        return self.fight.ended_at

    @property
    def is_kill(self) -> bool:
        return self.fight.is_kill


@dataclass
class Outing:
    instance: Instance
    logs: list[SeenLog]
    pulls: list[OutingPull]
    people: dict[str, LogPlayer] = field(default_factory=dict)  # by their name in the log
    ours: dict[str, Character] = field(default_factory=dict)  # the ones of them in the group

    @property
    def starts_at(self) -> datetime:
        return min(pull.started_at for pull in self.pulls)

    @property
    def ends_at(self) -> datetime:
        return max(pull.ended_at for pull in self.pulls)

    @property
    def reports(self) -> list[str]:
        return [log.report for log in self.logs]

    @property
    def dead(self) -> set[str]:
        return {pull.boss for pull in self.pulls if pull.is_kill}

    @property
    def is_live(self) -> bool:
        """They may still be there: something is alive and they have not stopped for long."""
        is_done = self.dead >= set(INSTANCES[self.instance].bosses)
        return not is_done and weeks.utc_now() - self.ends_at < QUIET

    @property
    def is_ours(self) -> bool:
        decided = {log.is_ours for log in self.logs}
        if True in decided or False in decided:
            return True in decided
        return len(self.ours) >= MIN_PEOPLE


# --- Saving the logs


def to_data(fights: list[LogFight]) -> dict:
    players = {player for fight in fights for player in fight.players}
    return {
        "players": {str(p.id): [p.name, p.wow_class] for p in sorted(players, key=lambda p: p.id)},
        "fights": [
            {
                "id": fight.id,
                "encounter": fight.encounter_id,
                "start": fight.started_at.timestamp(),
                "end": fight.ended_at.timestamp(),
                "kill": fight.is_kill,
                "percent": fight.boss_percent,
                "players": [player.id for player in fight.players],
            }
            for fight in fights
        ],
    }


def from_data(data: dict) -> list[LogFight]:
    players = {int(n): LogPlayer(int(n), *values) for n, values in data["players"].items()}
    return [
        LogFight(
            id=fight["id"],
            encounter_id=fight["encounter"],
            started_at=datetime.fromtimestamp(fight["start"], UTC),
            ended_at=datetime.fromtimestamp(fight["end"], UTC),
            is_kill=fight["kill"],
            boss_percent=fight["percent"],
            players=tuple(players[n] for n in fight["players"]),
        )
        for fight in data["fights"]
    ]


def save_log(db: Session, report: str, fights: list[LogFight]) -> None:
    """Keep what a log says, one row per instance. A log that is still being recorded grows."""
    by_instance: dict[Instance, list[LogFight]] = {}
    for fight in fights:
        if fight.encounter_id in ENCOUNTERS:
            by_instance.setdefault(ENCOUNTERS[fight.encounter_id][0], []).append(fight)
    for instance, found in by_instance.items():
        log = db.get(SeenLog, (report, instance))
        if log is None:
            log = SeenLog(report=report, instance=instance, data={}, applied=0)
            db.add(log)
        data = to_data(found)
        if log.data == data:
            continue
        log.data = data
        log.first_at = min(fight.started_at for fight in found)
        log.last_at = max(fight.ended_at for fight in found)
    db.flush()


def refresh_live(db: Session) -> None:
    """The logs of the raids that are going on now, of the group or not, to not wait until each
    character's turn."""
    ours = select(BossPull.report).join(Raid).where(Raid.is_live).distinct()
    reports = set(db.scalars(ours)) | {r for o in find_live(db) for r in o.reports}
    for report in sorted(reports):
        try:
            save_log(db, report, fetch_fights(report_url(report)))
        except LogError as error:
            logger.warning("Could not follow the log %s: %s", report, error)
    # The saves of who is there grow at the same time
    for outing in find_live(db):
        for pull in outing.pulls:
            here = {normalize_name(player.name) for player in pull.fight.players}
            for name, character in outing.ours.items():
                if pull.is_kill and name in here:
                    add_kill(
                        db, character.id, outing.instance, pull.boss, pull.ended_at, pull.report
                    )
    db.commit()


def find_live(db: Session) -> list[Outing]:
    now = weeks.utc_now()
    return [outing for outing in find_outings(db, now - DAY, now + QUIET) if outing.is_live]


# --- From logs to outings


def split(log: SeenLog) -> list[Outing]:
    """The nights inside a log. Nearly always there is only one."""
    encounters = INSTANCES[log.instance].encounters
    nights: list[list[OutingPull]] = []
    for fight in sorted(from_data(log.data), key=lambda fight: fight.started_at):
        pull = OutingPull(log.report, fight, encounters[fight.encounter_id])
        if nights and pull.started_at - nights[-1][-1].ended_at < NIGHT:
            nights[-1].append(pull)
        else:
            nights.append([pull])
    return [Outing(log.instance, [log], pulls) for pulls in nights]


def get_people(pulls: list[OutingPull]) -> dict[str, LogPlayer]:
    # The save comes from the kills, so whoever only saw wipes doesn't count, unless nothing died
    counted = [pull for pull in pulls if pull.is_kill] or pulls
    return {normalize_name(p.name): p for pull in counted for p in pull.fight.players}


def is_same(a: Outing, b: Outing) -> bool:
    """Two logs of the same raid: the same people at the same time, or one right after the other."""
    if a.instance != b.instance:
        return False
    if max(a.starts_at, b.starts_at) - min(a.ends_at, b.ends_at) > LOG_BEFORE:
        return False
    # Even who dies early or leaves shares most of the group
    shared = a.people.keys() & b.people.keys()
    return len(shared) * 2 > min(len(a.people), len(b.people))


def find_outings(db: Session, start: datetime, end: datetime) -> list[Outing]:
    """What our characters did between two moments, from the first one."""
    rows = db.scalars(
        select(SeenLog)
        .where(SeenLog.last_at >= start, SeenLog.first_at < end)
        .order_by(SeenLog.first_at, SeenLog.report)
    )
    joined: list[Outing] = []
    for log in rows:
        for outing in split(log):
            outing.people = get_people(outing.pulls)
            for other in [other for other in joined if is_same(other, outing)]:
                joined.remove(other)
                outing = Outing(
                    outing.instance,
                    other.logs + outing.logs,
                    add_pulls(other.pulls, outing.pulls),
                    outing.people | other.people,
                )
            joined.append(outing)

    characters = db.scalars(select(Character).where(~Character.is_archived)).all()
    for outing in joined:
        everyone = list(outing.people.values())
        seen: set[int] = set()  # each person comes with one character
        for name, log_player in outing.people.items():
            character = find_character(log_player, everyone, list(characters))
            if character is not None and character.person not in seen:
                seen.add(character.person)
                outing.ours[name] = character
    found = [o for o in joined if o.ours and start <= o.starts_at < end]
    return sorted(found, key=lambda outing: outing.starts_at)


# --- From outings to raids


def get_raids(db: Session, instance: Instance, start: datetime, end: datetime) -> list[Raid]:
    query = (
        select(Raid)
        .where(Raid.instance == instance, Raid.starts_at >= start, Raid.starts_at < end)
        .options(selectinload(Raid.pulls), selectinload(Raid.kills), selectinload(Raid.loot))
        .order_by(Raid.starts_at)
    )
    return list(db.scalars(query))


def has_outing(raid: Raid, outing: Outing) -> bool:
    """If what was done in this raid is that outing, from the same log or from another."""
    reports = set(outing.reports)
    return any(
        ours.started_at < pull.ended_at
        and pull.started_at < ours.ended_at
        and (ours.report in reports or ours.boss == pull.boss)
        and shares_people(raid, outing)
        for ours in raid.pulls
        for pull in outing.pulls
    )


def shares_people(raid: Raid, outing: Outing) -> bool:
    """Two raids of the group can be at the same time, with different people."""
    came = {s.character_id for s in raid.signups if s.status == SignupStatus.YES}
    return not came or any(character.id in came for character in outing.ours.values())


def find_done(db: Session, outing: Outing) -> Raid | None:
    """The raid that this outing already is."""
    raids = get_raids(
        db, outing.instance, outing.starts_at - LOG_AFTER, outing.starts_at + LOG_BEFORE
    )
    for raid in raids:
        if has_outing(raid, outing):
            return raid
    # Or one that someone marked by hand, without its log
    by_hand = (raid for raid in raids if raid.was_done and not raid.pulls)
    return next((raid for raid in by_hand if shares_people(raid, outing)), None)


def find_date(db: Session, outing: Outing) -> Raid | None:
    """The date that was proposed for that night, the closest one if there are several. If most of
    the people who said yes are not there, it is something else."""
    came = {character.player_id for character in outing.ours.values()}

    def is_it(raid: Raid) -> bool:
        going = {signup.player_id for signup in raid.signups if signup.status in GOING}
        return not raid.was_done and len(going & came) * 2 >= len(going)

    raids = get_raids(
        db, outing.instance, outing.starts_at - LOG_AFTER, outing.starts_at + LOG_BEFORE
    )
    return min(
        (raid for raid in raids if is_it(raid)),
        key=lambda raid: (raid.is_retired, abs(raid.starts_at - outing.starts_at)),
        default=None,
    )


def save_people(db: Session, raid: Raid, outing: Outing, is_start: bool) -> None:
    """Who came, from the log. While the raid goes on, whoever is not in it did not come. After
    that nobody is removed: someone may have corrected it by hand."""
    signups = {signup.person: signup for signup in raid.signups}
    guests = {normalize_name(guest.name): guest for guest in raid.guests}
    going = {s.character_id for s in raid.signups if s.status == SignupStatus.YES}
    is_known = all(
        outing.ours[name].id in going if name in outing.ours else name in guests
        for name in outing.people
    )
    roles = {} if is_known else read_roles(outing)
    classes = {item.value for item in WowClass}
    came = {character.person for character in outing.ours.values()}

    for name, log_player in outing.people.items():
        if character := outing.ours.get(name):
            signup = signups.get(character.person)
            if signup is None:
                signup = Signup(player_id=character.player_id)
                raid.signups.append(signup)
            # What the person chose is better than what the log guesses
            if signup.character_id != character.id or signup.role is None:
                signup.role = roles.get(name) or character.role
            signup.character_id, signup.status = character.id, SignupStatus.YES
            signup.updated_at = datetime.now(UTC)
            if name in guests:  # we did not know who it was
                raid.guests.remove(guests[name])
            continue
        guest = guests.get(name)
        if guest is None:
            guest = Guest(name=log_player.name[:40])
            raid.guests.append(guest)
        guest.role = roles.get(name) or guest.role
        if log_player.wow_class in classes:
            guest.wow_class = WowClass(log_player.wow_class)
    if is_start:
        for signup in list(raid.signups):
            if signup.person not in came and signup.status != SignupStatus.NO:
                raid.signups.remove(signup)
        for name, guest in guests.items():
            if name not in outing.people and guest in raid.guests:
                raid.guests.remove(guest)


def read_roles(outing: Outing) -> dict:
    """The role of each name. It is asked to every log until everyone has one."""
    roles = {}
    for log in outing.logs:
        if len(roles) >= len(outing.people):
            break
        pulls = [pull for pull in outing.pulls if pull.report == log.report]
        if not pulls:  # everything in it is better in another log
            continue
        names = {p.id: normalize_name(p.name) for pull in pulls for p in pull.fight.players}
        found = fetch_roles(report_url(log.report), [pull.fight.id for pull in pulls])
        roles = {names[n]: role for n, role in found.items() if n in names} | roles
    return roles


def apply(db: Session, raid: Raid, outing: Outing) -> bool:
    """Put in a raid what its logs say. True if there was something new."""
    is_start = raid.is_live or not raid.was_done
    before = {(pull.report, pull.fight_id) for pull in raid.pulls}
    others = [pull for pull in raid.pulls if pull.report not in outing.reports]
    new = [
        BossPull(
            report=pull.report,
            fight_id=pull.fight.id,
            boss=pull.boss,
            started_at=pull.started_at,
            ended_at=pull.ended_at,
            is_kill=pull.is_kill,
            boss_percent=pull.fight.boss_percent,
        )
        for pull in outing.pulls
    ]
    pulls = add_pulls(others, new)
    if not raid.was_done and not raid.was_found:
        keep_proposal(raid)
        raid.starts_at = outing.starts_at.replace(second=0, microsecond=0)
    is_new = {(pull.report, pull.fight_id) for pull in pulls} != before
    if is_new:
        if is_start:
            raid.is_live, raid.is_retired = True, False
            raid.continues = None
        raid.was_logged = True
        raid.log_url = raid.log_url or report_url(outing.reports[0])
        db.flush()
        # Now that we know what died: is it the next part of an earlier raid, or another group?
        save_pulls(raid, pulls)
        db.flush()
        options.arrange(db, raid.instance, raid.starts_at)
        save_people(db, raid, outing, is_start)
    for log in outing.logs:
        log.applied = len(log.data["fights"])
    db.flush()
    return is_new


def is_news(outing: Outing) -> bool:
    return any(log.applied != len(log.data["fights"]) for log in outing.logs)


def is_before_guild(db: Session, outing: Outing) -> bool:
    """When the whole guild was added, some old outings got enough people to be raids. They stay in
    the timeline, but what we had done until then does not change."""
    guild = get_guild(db)
    if guild is None or outing.starts_at >= guild.first_read_at:
        return False
    with_player = [character for character in outing.ours.values() if character.player_id]
    return len(with_player) < MIN_PEOPLE and not any(log.is_ours for log in outing.logs)


def take(db: Session, outing: Outing) -> tuple[Raid | None, bool]:
    """The raid of an outing, created if needed, and if it has changed. No raid if it is not of the
    group."""
    raid = find_done(db, outing)
    if raid is None:
        if not outing.is_ours or is_before_guild(db, outing):
            return None, False
        raid = find_date(db, outing)
    if raid is None:
        starts_at = outing.starts_at.replace(second=0, microsecond=0)
        raid = Raid(instance=outing.instance, starts_at=starts_at, was_found=True)
        db.add(raid)
        db.flush()
        logger.info("Found a raid in the logs: %s", outing.instance)
    return raid, apply(db, raid, outing)


def close(db: Session, raid: Raid) -> None:
    """The raid is over. Only now the other dates of the week go on from it, or go away."""
    raid.is_live = False
    raid.performances_at = None
    db.flush()
    options.settle(db, raid)


def is_quiet(raid: Raid) -> bool:
    last = max((pull.ended_at for pull in raid.pulls), default=raid.starts_at)
    return weeks.utc_now() - last >= QUIET


def update_raids(db: Session) -> bool:
    """Bring the raids up to date with the logs. True if some of them is over now."""
    now = weeks.utc_now()
    late = []
    # All at once: the same log can be in several outings, and the first one marks it as read
    for outing in [o for o in find_outings(db, now - RECENT, now + QUIET) if is_news(o)]:
        raid, is_new = take(db, outing)
        if raid is not None and is_new and not raid.is_live:  # more pulls after it was over
            late.append(raid)
    closed = [
        raid
        for raid in db.scalars(select(Raid).where(Raid.is_live).order_by(Raid.starts_at)).all()
        if options.is_complete(raid) or is_quiet(raid)
    ]
    for raid in closed:
        close(db, raid)
    for raid in late:
        options.settle(db, raid)
    db.commit()
    return bool(closed or late)


def adopt(db: Session, report: str, instance: Instance, starts_at: datetime) -> Raid | None:
    """The admin says that an outing is a raid of the group, however many of them came."""
    for outing in find_outings(db, starts_at - NIGHT, starts_at + NIGHT):
        is_it = report in outing.reports and abs(outing.starts_at - starts_at) < timedelta(
            minutes=1
        )
        if outing.instance != instance or not is_it:
            continue
        for log in outing.logs:
            log.is_ours = True
        raid, _ = take(db, outing)
        if raid is not None and raid.is_live and (options.is_complete(raid) or is_quiet(raid)):
            close(db, raid)
        return raid
    return None


def reject(db: Session, raid: Raid) -> None:
    """The raid is being deleted, so its logs must not bring it back."""
    for report in {pull.report for pull in raid.pulls}:
        if log := db.get(SeenLog, (report, raid.instance)):
            log.is_ours = False


# --- The timeline


@dataclass(frozen=True)
class TimelineEntry:
    """An outing as the website shows it. A raid done without a log is one too."""

    instance: Instance
    starts_at: datetime
    bosses: list[str]  # dead
    wipes: int | None
    people: int
    character_ids: list[int]
    reports: list[str]
    raid_id: int | None
    is_live: bool


def get_timeline(
    db: Session, raids: list[Raid], start: datetime, end: datetime
) -> list[TimelineEntry]:
    """Everything our characters did in a week, with the group or not. `raids` are ours."""
    done = {raid.id: raid for raid in raids if raid.was_done}
    entries, shown = [], set()
    for outing in find_outings(db, start, end):
        raid = next(
            (
                raid
                for raid in done.values()
                if raid.instance == outing.instance and has_outing(raid, outing)
            ),
            None,
        )
        if raid is not None:
            shown.add(raid.id)
        entries.append(
            TimelineEntry(
                instance=outing.instance,
                starts_at=outing.starts_at,
                bosses=sorted(outing.dead),
                wipes=sum(not pull.is_kill for pull in outing.pulls),
                people=len(outing.people),
                character_ids=[character.id for character in outing.ours.values()],
                reports=outing.reports,
                raid_id=raid.id if raid else None,
                is_live=raid.is_live if raid else outing.is_live,
            )
        )
    for raid in done.values():
        if raid.id in shown:
            continue
        came = [s.character_id for s in raid.signups if s.status == SignupStatus.YES]
        entries.append(
            TimelineEntry(
                instance=raid.instance,
                starts_at=raid.starts_at,
                bosses=sorted(kill.boss for kill in raid.kills),
                wipes=sum(log.wipes for log in raid.boss_logs) if raid.boss_logs else None,
                people=len(came) + len(raid.guests),
                character_ids=[n for n in came if n is not None],
                reports=list(dict.fromkeys(pull.report for pull in raid.pulls)),
                raid_id=raid.id,
                is_live=raid.is_live,
            )
        )
    return sorted(entries, key=lambda entry: entry.starts_at)
