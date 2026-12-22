"""Compare a Warcraft Logs report with a raid of the calendar."""

from collections import Counter
from dataclasses import dataclass
from datetime import timedelta

from raid_calendar.core.instances import INSTANCES
from raid_calendar.models import Character, Raid, SignupStatus
from raid_calendar.services.warcraft_logs import LogError, LogFight, LogPlayer, normalize_name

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
class LogMatch:
    bosses: list[BossSummary]
    seconds: int
    characters: list[Character]  # our characters seen in the log
    outsiders: list[LogPlayer]  # people in the log who are not in the group
    absent: list[Character]  # signed up, but not in the log


def match_log(raid: Raid, fights: list[LogFight], characters: list[Character]) -> LogMatch:
    encounters = INSTANCES[raid.instance].encounters
    fights = [fight for fight in fights if fight.encounter_id in encounters]
    if not fights:
        raise LogError("The log has no bosses of this raid")
    first, last = raid.starts_at - LOG_BEFORE, raid.starts_at + LOG_AFTER
    fights = [fight for fight in fights if first <= fight.started_at <= last]
    if not fights:
        raise LogError("The log is from another day")

    attempts: dict[str, list[LogFight]] = {}
    for fight in fights:
        attempts.setdefault(encounters[fight.encounter_id], []).append(fight)
    start, end = min(f.started_at for f in fights), max(f.ended_at for f in fights)

    # The save comes from the kills, so people who only saw wipes don't count, unless nothing died
    counted = [fight for fight in fights if fight.is_kill] or fights
    # Counts how many bosses each one was in: the most regular people come first
    seen = Counter(player for fight in counted for player in fight.players)

    found: dict[int, Character] = {}  # by player: each person comes with one character
    outsiders = []
    for log_player, _ in seen.most_common():
        character = find_character(log_player, list(seen), characters)
        if character is None:
            outsiders.append(log_player)
        else:
            found.setdefault(character.player_id, character)

    return LogMatch(
        bosses=[
            summarize(boss, attempts[boss])
            for boss in INSTANCES[raid.instance].bosses
            if boss in attempts
        ],
        seconds=round((end - start).total_seconds()),
        characters=list(found.values()),
        outsiders=outsiders,
        absent=[
            signup.character
            for signup in raid.signups
            if signup.status == SignupStatus.YES
            and signup.character is not None
            and signup.player_id not in found
        ],
    )


def summarize(boss: str, attempts: list[LogFight]) -> BossSummary:
    kill = next((fight for fight in attempts if fight.is_kill), None)
    left = [f.boss_percent for f in attempts if f.boss_percent is not None]
    return BossSummary(
        boss=boss,
        wipes=sum(not fight.is_kill for fight in attempts),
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
