"""Who goes to a proposal and as what. People choose a place, like in Raid-Helper, and the character
that fills it is worked out here. What really happened is said later by the log."""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from raid_calendar.core.weeks import week_start_of
from raid_calendar.models import (
    Character,
    CharacterSheet,
    LoggedKill,
    Performance,
    Player,
    Raid,
    SignupStatus,
    Spot,
)
from raid_calendar.models.specs import SPOT_ROLE, is_active, spec_for, spec_of, spots_of
from raid_calendar.services.saves import get_saves
from raid_calendar.services.sheets import can_raid, main_spec, read_data


def talents_of(db: Session, character: Character) -> str:
    data = read_data(db.get(CharacterSheet, character.id))
    return (data and main_spec(data)) or ""


def get_busy(db: Session, raid: Raid) -> set[int]:
    """The characters with a save of another group."""
    earlier = {signup.character_id for part in raid.earlier_parts() for signup in part.signups}
    return {
        save.character_id
        for save in get_saves(db, week_start_of(raid.starts_at))
        if save.instance == raid.instance and save.character_id not in earlier
    }


def count_kills(db: Session, character: Character, spot: Spot) -> int:
    """How many times it has gone with the role of that place."""
    role = SPOT_ROLE[spot]
    return sum(
        db.scalar(
            select(func.count()).where(table.character_id == character.id, table.role == role)
        )
        for table in (Performance, LoggedKill)
    )


def choose(
    db: Session, raid: Raid, player: Player, spot: Spot | None
) -> tuple[Character, Spot] | None:
    """The character for a place: one without a save, with those talents, and used to it. Without a
    place, the same for any of them."""
    characters = [c for c in player.characters if not c.is_archived and can_raid(db, c)]
    options = [
        (character, place)
        for character in characters
        for place in Spot
        if place in spots_of(character.wow_class) and spot in (None, place)
    ]
    if not options:
        return None
    busy = get_busy(db, raid)

    def fit(option: tuple[Character, Spot]) -> tuple:
        character, place = option
        return (
            character.id not in busy,
            is_active(character.wow_class, place, talents_of(db, character)),
            count_kills(db, character, place),
            character.is_main,
            character.role == SPOT_ROLE[place],
            -character.id,
        )

    return max(options, key=fit)


def fill(
    db: Session,
    raid: Raid,
    player: Player,
    status: SignupStatus,
    spot: Spot | None,
    character: Character | None,
) -> dict | None:
    """The answer to save. None: nobody of them can go there."""
    if status == SignupStatus.NO:
        return {"character_id": None, "role": None, "spec": None}
    current = next((s for s in raid.signups if s.player_id == player.id and s.character), None)
    if current and character is None and spot in (None, current.spot):
        character = current.character  # what they had chosen
    if current and spot is None and character is current.character:
        return {"character_id": character.id, "role": current.role, "spec": current.spec}
    if character is None:
        found = choose(db, raid, player, spot)
        if found is None:
            return None
        character, spot = found
    talents = talents_of(db, character)
    if spot is None:
        return {
            "character_id": character.id,
            "role": character.role,
            "spec": spec_of(character.wow_class, character.role, talents),
        }
    if spot not in spots_of(character.wow_class):
        return None
    return {
        "character_id": character.id,
        "role": SPOT_ROLE[spot],
        "spec": spec_for(character.wow_class, spot, talents),
    }
