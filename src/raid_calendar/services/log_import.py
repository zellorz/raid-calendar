"""Compare a Warcraft Logs report with a raid of the calendar."""

from collections import Counter
from dataclasses import dataclass
from datetime import timedelta

from raid_calendar.core.instances import INSTANCES
from raid_calendar.models import Character, Raid, SignupStatus
from raid_calendar.services.warcraft_logs import LogError, LogKill, LogPlayer, normalize_name

# A report can hold several raids: only what happened around this one counts
LOG_BEFORE = timedelta(hours=3)
LOG_AFTER = timedelta(hours=10)


@dataclass(frozen=True)
class LogMatch:
    bosses: list[str]
    characters: list[Character]  # our characters seen in the log
    outsiders: list[LogPlayer]  # people in the log who are not in the group
    absent: list[Character]  # signed up, but not in the log


def match_log(raid: Raid, kills: list[LogKill], characters: list[Character]) -> LogMatch:
    encounters = INSTANCES[raid.instance].encounters
    kills = [kill for kill in kills if kill.encounter_id in encounters]
    if not kills:
        raise LogError("The log has no kills of this raid")
    first, last = raid.starts_at - LOG_BEFORE, raid.starts_at + LOG_AFTER
    kills = [kill for kill in kills if first <= kill.killed_at <= last]
    if not kills:
        raise LogError("The log is from another day")

    dead = {encounters[kill.encounter_id] for kill in kills}
    # Counts how many bosses each one was in: the most regular people come first
    seen = Counter(player for kill in kills for player in kill.players)

    found: dict[int, Character] = {}  # by player: each person comes with one character
    outsiders = []
    for log_player, _ in seen.most_common():
        character = find_character(log_player, list(seen), characters)
        if character is None:
            outsiders.append(log_player)
        else:
            found.setdefault(character.player_id, character)

    return LogMatch(
        bosses=[boss for boss in INSTANCES[raid.instance].bosses if boss in dead],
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
