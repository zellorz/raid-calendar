from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from raid_calendar.models.enums import Role, WowClass

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=40)]


class CharacterWrite(BaseModel):
    name: Name
    wow_class: WowClass | None = None  # by default, the one that Blizzard says
    role: Role


class CharacterRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    wow_class: WowClass
    role: Role
    player_id: int | None  # empty: of the guild, and nobody has claimed it
    level: int | None
    in_guild: bool
    is_archived: bool
    is_main: bool


class NewLogs(BaseModel):
    found: int


class OwnerWrite(BaseModel):
    player_id: int | None  # null: of nobody. Only the admin can do it


class PlayerWrite(BaseModel):
    name: Name


class PlayerCreate(PlayerWrite):
    device_id: str = Field(min_length=16, max_length=64)


class MainsWrite(BaseModel):
    character_ids: list[int] = Field(min_length=1, max_length=2)


class DiscordWrite(BaseModel):
    discord_id: str | None = Field(pattern=r"^\d{15,22}$")  # null disconnects it


class DiscordUser(BaseModel):
    id: str
    name: str


class PlayerRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    created_at: datetime
    discord_id: str | None
    characters: list[CharacterRead]
