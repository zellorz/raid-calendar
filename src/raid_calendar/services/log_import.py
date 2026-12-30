"""Compare a Warcraft Logs report with a raid of the calendar."""

from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timedelta

from raid_calendar.core.instances import INSTANCES
from raid_calendar.models import GOING, BossKill, BossLog, BossPull, Character, Player, Raid
from raid_calendar.services.warcraft_logs import (
    REPORT_CODE,
    LogError,
    LogFight,
    LogPlayer,
    fight_url,
    loose_name,
    normalize_name,
    report_url,
)

# A report can hold several raids: only what happened around this one counts
LOG_BEFORE = timedelta(hours=3)
LOG_AFTER = timedelta(hours=10)


@dataclass(frozen=True)
class BossSummary:
    boss: str
    wipes: int
    kill_seconds: int | None
    best_percent: float | None


@dataclass(frozen=True)
class Pull:
    boss: str
    started_at: datetime
    ended_at: datetime
    is_kill: bool
    boss_percent: float | None
    fight_id: int | None = None  # inside its report


@dataclass(frozen=True)
class LogMember:
    """Someone in the log and who they are in the group, if they are in it."""

    log_player: LogPlayer
    player_id: int | None = None
    character: Character | None = None
    is_suggestion: bool = False


@dataclass(frozen=True)
class LogMatch:
    pulls: list[Pull]
    fight_ids: list[int]
    members: list[LogMember]
    absent: list[Character]  # signed up, but not in the log


def match_log(
    raid: Raid, fights: list[LogFight], players: list[Player], free: list[Character] | None = None
) -> LogMatch:
    """Compare a log with the raid. `free` are the characters of the guild without a player."""
    encounters = INSTANCES[raid.instance].encounters
    fights = [fight for fight in fights if fight.encounter_id in encounters]
    if not fights:
        raise LogError("The log has no bosses of this raid")
    first, last = raid.starts_at - LOG_BEFORE, raid.starts_at + LOG_AFTER
    fights = [fight for fight in fights if first <= fight.started_at <= last]
    if not fights:
        raise LogError("The log is from another day")

    # The save comes from the kills, so people who only saw wipes don't count, unless nothing died
    counted = [fight for fight in fights if fight.is_kill] or fights
    # Counts how many bosses each one was in: the most regular people come first
    seen = Counter(player for fight in counted for player in fight.players)

    everyone = [log_player for log_player, _ in seen.most_common()]
    characters = [c for player in players for c in player.characters if not c.is_archived]
    characters += free or []

    members: dict[LogPlayer, LogMember] = {}
    found: set[int] = set()  # each person comes with one character
    for log_player in everyone:
        character = find_character(log_player, everyone, characters)
        if character is not None and character.person not in found:
            found.add(character.person)
            members[log_player] = LogMember(log_player, character.player_id, character)
    for log_player in everyone:
        if log_player not in members:
            suggestion = suggest(log_player, [p for p in players if p.id not in found])
            if suggestion.player_id is not None:
                found.add(suggestion.player_id)
            members[log_player] = suggestion

    return LogMatch(
        pulls=[
            Pull(
                boss=encounters[fight.encounter_id],
                started_at=fight.started_at,
                ended_at=fight.ended_at,
                is_kill=fight.is_kill,
                boss_percent=fight.boss_percent,
                fight_id=fight.id,
            )
            for fight in fights
        ],
        fight_ids=[fight.id for fight in fights],
        members=[members[log_player] for log_player in everyone],
        absent=[
            signup.character
            for signup in raid.signups
            if signup.status in GOING
            and signup.character is not None
            and signup.person not in found
        ],
    )


# Two people recording the same pull never start or stop at exactly the same time
CLOCK_MARGIN = timedelta(seconds=10)


def add_pulls[T: (BossPull, Pull)](others: list[T], new: list[T]) -> list[T]:
    """Join the pulls of several logs. A group can only fight once at a time, so two pulls of the
    same boss at the same time are the same one, recorded by two people: the best copy stays."""
    result = list(others)
    for pull in new:
        same = [
            other
            for other in result
            if other.boss == pull.boss
            and other.started_at < pull.ended_at - CLOCK_MARGIN
            and pull.started_at < other.ended_at - CLOCK_MARGIN
        ]
        # Someone who died early or left can have half of the fight, and without the kill
        best = max([pull, *same], key=lambda p: (p.is_kill, p.ended_at - p.started_at))
        result = [other for other in result if other not in same] + [best]
    return sorted(result, key=lambda pull: pull.started_at)


def save_pulls(raid: Raid, pulls: list[BossPull]) -> None:
    """Keep the pulls of a raid and what follows from them. Bosses are added, never removed:
    someone could have marked them by hand."""
    raid.pulls = pulls
    raid.performances_at = None  # to read them again, now with this
    bosses, raid.log_seconds = summarize(pulls)
    earlier = {kill.boss for part in raid.earlier_parts() for kill in part.kills}
    known = {kill.boss for kill in raid.kills}
    logs = {log.boss: log for log in raid.boss_logs}
    for boss in bosses:
        if boss.kill_seconds is not None and boss.boss not in known | earlier:
            raid.kills.append(BossKill(boss=boss.boss))
        log = logs.get(boss.boss)
        if log is None:
            log = BossLog(boss=boss.boss)
            raid.boss_logs.append(log)
        log.wipes = boss.wipes
        log.kill_seconds = boss.kill_seconds
        log.best_percent = boss.best_percent


def link_bosses(raid: Raid) -> dict[str, str]:
    """Where to see each boss in Warcraft Logs: its kill or, if it is alive, the last try. What
    was done in the earlier parts counts too."""
    links: dict[str, str] = {}
    parts = [raid, *raid.earlier_parts()]
    pulls = sorted((pull for part in parts for pull in part.pulls), key=lambda p: p.started_at)
    for pull in sorted(pulls, key=lambda pull: pull.is_kill):  # the kill, at the end, wins
        links[pull.boss] = fight_url(pull.report, pull.fight_id)
    for part in parts:  # imported before we kept every pull, or only linked
        if part.log_url and not part.pulls:
            code = REPORT_CODE.search(part.log_url)  # without the fight that was open when copied
            link = report_url(code[1]) if code else part.log_url
            links = {kill.boss: link for kill in part.kills} | links
    return links


def summarize(pulls: list[Pull] | list[BossPull]) -> tuple[list[BossSummary], int]:
    """How each boss went, in the order they were fought, and how long it all took."""
    if not pulls:
        return [], 0
    bosses: dict[str, list] = {}
    for pull in sorted(pulls, key=lambda pull: pull.started_at):
        bosses.setdefault(pull.boss, []).append(pull)
    start, end = min(p.started_at for p in pulls), max(p.ended_at for p in pulls)
    return (
        [summarize_boss(boss, attempts) for boss, attempts in bosses.items()],
        round((end - start).total_seconds()),
    )


def summarize_boss(boss: str, attempts: list[Pull] | list[BossPull]) -> BossSummary:
    kill = next((pull for pull in attempts if pull.is_kill), None)
    left = [pull.boss_percent for pull in attempts if pull.boss_percent is not None]
    return BossSummary(
        boss=boss,
        wipes=sum(not pull.is_kill for pull in attempts),
        kill_seconds=round((kill.ended_at - kill.started_at).total_seconds()) if kill else None,
        best_percent=min(100, max(0, min(left))) if left and kill is None else None,
    )


def find_character(
    log_player: LogPlayer, everyone: list[LogPlayer], characters: list[Character]
) -> Character | None:
    full_name = normalize_name(log_player.name)
    for character in characters:
        if normalize_name(character.name) == full_name:
            return character

    # Someone may have typed only the first name. Accept it if it can only be one person
    first_name = full_name.split(" ")[0]
    same_first_name = [p for p in everyone if normalize_name(p.name).split(" ")[0] == first_name]
    if len(same_first_name) > 1:
        return None
    for character in characters:
        if normalize_name(character.name) == first_name:
            return character if character.wow_class == log_player.wow_class else None
    return None


def suggest(log_player: LogPlayer, players: list[Player]) -> LogMember:
    """Guess who an unknown name could be, looking at similar characters and at the nicks."""
    full_name = loose_name(log_player.name)
    names = {full_name, full_name.split(" ")[0]}
    options = [
        LogMember(log_player, player.id, character, is_suggestion=True)
        for player in players
        for character in player.characters
        if not character.is_archived and loose_name(character.name) in names
    ] or [
        LogMember(log_player, player.id, is_suggestion=True)
        for player in players
        if loose_name(player.name) in names
    ]
    return options[0] if len(options) == 1 else LogMember(log_player)
