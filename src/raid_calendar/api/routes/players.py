from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from raid_calendar.api.deps import DbSession, IsAdmin, require_admin
from raid_calendar.models import RAID_LEVEL, Character, CharacterKill, DiscordSignup, Player
from raid_calendar.schemas.player import (
    CharacterRead,
    CharacterWrite,
    DiscordUser,
    DiscordWrite,
    MainsWrite,
    NewLogs,
    OwnerWrite,
    PlayerCreate,
    PlayerRead,
    PlayerWrite,
)
from raid_calendar.services import blizzard, guild, kills, raid_helper
from raid_calendar.services.blizzard import BlizzardError
from raid_calendar.services.warcraft_logs import LogError, is_configured

router = APIRouter(tags=["players"])


def get_player(db: DbSession, player_id: int) -> Player:
    player = db.get(Player, player_id)
    if player is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Player not found")
    return player


def get_character(db: DbSession, character_id: int) -> Character:
    character = db.get(Character, character_id)
    if character is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Character not found")
    return character


def commit_unique_name(db: DbSession) -> None:
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "That name is already taken") from error


def with_class(data: CharacterWrite) -> CharacterWrite:
    """Complete a character with its class, and with its name as it is in the game."""
    if data.wow_class is not None:
        return data
    try:
        if not blizzard.is_configured():
            raise BlizzardError("Character sheets are disabled")
        name, wow_class = blizzard.fetch_identity(data.name)
    except BlizzardError as error:
        # Its own code: the web answers to it by asking for the class
        raise HTTPException(status.HTTP_424_FAILED_DEPENDENCY, str(error)) from error
    return data.model_copy(update={"name": name, "wow_class": wow_class})


@router.get("/players")
def list_players(db: DbSession) -> list[PlayerRead]:
    query = (
        select(Player).options(selectinload(Player.characters)).order_by(func.lower(Player.name))
    )
    return [PlayerRead.model_validate(player) for player in db.scalars(query)]


@router.post("/players", status_code=status.HTTP_201_CREATED)
def create_player(data: PlayerCreate, db: DbSession, admin: IsAdmin) -> PlayerRead:
    """Create a player. One per device, except for the admin, who can add anyone."""
    device_id = None if admin else data.device_id
    # Not real security (clearing the browser gives a new ID), just a brake for jokers
    if device_id and db.scalar(select(Player).where(Player.device_id == device_id)):
        raise HTTPException(status.HTTP_409_CONFLICT, "This device already created a player")
    player = Player(name=data.name, device_id=device_id)
    db.add(player)
    commit_unique_name(db)
    return PlayerRead.model_validate(player)


@router.put("/players/{player_id}")
def rename_player(player_id: int, data: PlayerWrite, db: DbSession) -> PlayerRead:
    player = get_player(db, player_id)
    player.name = data.name
    commit_unique_name(db)
    return PlayerRead.model_validate(player)


@router.get("/discord/users", dependencies=[Depends(require_admin)])
def list_discord_users(db: DbSession) -> list[DiscordUser]:
    """Who has answered in Discord and is not connected with anyone here yet."""
    connected = select(Player.discord_id).where(Player.discord_id.is_not(None))
    query = (
        select(DiscordSignup)
        .where(DiscordSignup.user_id.is_not(None), DiscordSignup.user_id.not_in(connected))
        .order_by(DiscordSignup.synced_at)
    )
    names = {row.user_id: row.name for row in db.scalars(query)}  # the latest name wins
    users = [DiscordUser(id=user_id, name=name) for user_id, name in names.items()]
    return sorted(users, key=lambda user: user.name.lower())


@router.put("/players/{player_id}/discord", dependencies=[Depends(require_admin)])
def connect_discord(
    player_id: int, data: DiscordWrite, db: DbSession, background: BackgroundTasks
) -> PlayerRead:
    """Say who a player is in Discord."""
    player = get_player(db, player_id)
    player.discord_id = data.discord_id
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT, "That Discord user is already connected"
        ) from error
    background.add_task(raid_helper.refresh_all)
    return PlayerRead.model_validate(player)


@router.delete(
    "/players/{player_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_admin)],
)
def delete_player(player_id: int, db: DbSession) -> None:
    """Delete a player with their characters and signups. The characters of the guild stay."""
    player = get_player(db, player_id)
    guild.release_all(db, player)
    db.delete(player)
    db.commit()


@router.post("/players/{player_id}/characters", status_code=status.HTTP_201_CREATED)
def create_character(player_id: int, data: CharacterWrite, db: DbSession) -> CharacterRead:
    player = get_player(db, player_id)
    # The ones of the guild are here already, waiting for someone to say that they are theirs
    free = guild.find_free(db, data.name)
    if free is not None:
        guild.give(db, free, player)
        free.role = data.role
        db.commit()
        return CharacterRead.model_validate(free)
    data = with_class(data)
    # Adding back an archived character recovers it, with its history
    character = db.scalar(
        select(Character).where(
            func.lower(Character.name) == data.name.lower(),
            Character.player_id == player.id,
            Character.is_archived,
        )
    )
    if character is None:
        character = Character(player_id=player.id)
        db.add(character)
    character.name, character.wow_class, character.role = data.name, data.wow_class, data.role
    character.is_archived = False
    commit_unique_name(db)
    return CharacterRead.model_validate(character)


@router.put("/characters/{character_id}")
def update_character(character_id: int, data: CharacterWrite, db: DbSession) -> CharacterRead:
    character = get_character(db, character_id)
    if data.wow_class is None and data.name == character.name:
        data.wow_class = character.wow_class
    data = with_class(data)
    if data.name != character.name:
        # What we found belongs to the old name
        db.execute(delete(CharacterKill).where(CharacterKill.character_id == character_id))
        character.logs_checked_at = None
    character.name, character.wow_class, character.role = data.name, data.wow_class, data.role
    commit_unique_name(db)
    return CharacterRead.model_validate(character)


@router.put("/characters/{character_id}/player")
def set_owner(character_id: int, data: OwnerWrite, db: DbSession, admin: IsAdmin) -> CharacterRead:
    """Say whose it is. Anyone can claim one that is of nobody. The rest, only the admin."""
    character = get_character(db, character_id)
    if not admin and data.player_id is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the admin can do that")
    if not admin and character.player_id not in (None, data.player_id):
        raise HTTPException(status.HTTP_409_CONFLICT, "That character belongs to someone else")
    player = get_player(db, data.player_id) if data.player_id is not None else None
    guild.give(db, character, player)
    db.commit()
    return CharacterRead.model_validate(character)


@router.put("/characters/{character_id}/main")
def choose_main(character_id: int, db: DbSession) -> PlayerRead:
    """The rest of the characters of that person are alts."""
    player = get_character(db, character_id).player
    if player is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "That character has no player")
    for character in player.characters:
        character.is_main = character.id == character_id
    db.commit()
    return PlayerRead.model_validate(player)


@router.post("/players/{player_id}/logs/refresh")
def find_logs(player_id: int, db: DbSession, background: BackgroundTasks) -> NewLogs:
    """Look for their logs now, without waiting for their turn."""
    if not is_configured():
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Logs are not configured")
    player = get_player(db, player_id)
    characters = [
        c
        for c in player.characters
        if not c.is_archived and (c.level is None or c.level >= RAID_LEVEL)
    ]
    try:
        found = kills.check_now(db, characters)
    except kills.TooSoonError as error:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too soon") from error
    except LogError as error:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(error)) from error
    background.add_task(raid_helper.refresh)
    background.add_task(kills.refresh_kills)  # the parses of what is new
    return NewLogs(found=found)


@router.put("/players/{player_id}/mains", dependencies=[Depends(require_admin)])
def set_mains(player_id: int, data: MainsWrite, db: DbSession) -> PlayerRead:
    """Everybody has one main. Only the admin can give two to someone."""
    player = get_player(db, player_id)
    chosen = set(data.character_ids)
    if not chosen <= {c.id for c in player.characters if not c.is_archived}:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Character not found")
    for character in player.characters:
        character.is_main = character.id in chosen
    db.commit()
    return PlayerRead.model_validate(player)


@router.delete("/characters/{character_id}", status_code=status.HTTP_204_NO_CONTENT)
def archive_character(character_id: int, db: DbSession) -> None:
    character = get_character(db, character_id)
    if character.in_guild:  # it stays in the website, but it is of nobody
        guild.give(db, character, None)
    else:
        character.is_archived = True
    db.commit()
