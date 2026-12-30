from pydantic import AwareDatetime, BaseModel, ConfigDict

from raid_calendar.schemas.player import CharacterRead


class GuildRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    name: str
    founded_at: AwareDatetime | None
    colors: dict[str, str]
    emblem_id: str | None
    read_at: AwareDatetime


class GuildPage(BaseModel):
    """The guild, if there is one, and the characters that nobody has claimed."""

    is_configured: bool
    guild: GuildRead | None
    characters: list[CharacterRead]
