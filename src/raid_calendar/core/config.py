from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

PAGES = {
    "admin",
    "assets",
    "boss",
    "bosses",
    "guia",
    "logos",
    "personajes",
    "raids",
    "progreso",
    "raid",
    "saves",
    "talents",
}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Raid Calendar"
    timezone: str = "Europe/Madrid"  # raid times are typed and shown in this zone
    invite_key: str = Field(min_length=16)  # shared by the whole group through the invite link
    # Short invite link: https://your-domain/<word>. Empty: only the link with the key works
    invite_word: str | None = Field(default=None, pattern=r"^[a-z0-9][a-z0-9-]{3,39}$")
    admin_key: str | None = Field(default=None, min_length=16)  # empty: nobody is admin
    # Warcraft Logs API client. Empty: logs are only linked, not read
    wcl_client_id: str | None = None
    wcl_client_secret: str | None = None
    # Blizzard API client. Empty: no character sheets
    blizzard_client_id: str | None = None
    blizzard_client_secret: str | None = None
    # Every character of this guild is added to the website. Empty: only the ones added by hand
    guild_name: str | None = None
    # Discord. Any of these empty, except the last one: no synchronization
    raid_helper_key: str | None = None
    discord_server_id: str | None = None
    discord_bot_token: str | None = None  # our own bot, the one that creates the channels
    # Category for the raids of each size, where their channels are created
    discord_category_10: str | None = None
    discord_category_20: str | None = None
    discord_category_40: str | None = None
    discord_user_id: str | None = None  # leader of the events, when nobody else is
    site_url: str | None = None  # to link each raid from Discord
    frontend_dir: str = "frontend/dist"

    postgres_user: str
    postgres_password: str
    postgres_db: str
    postgres_host: str = "localhost"
    postgres_port: int = 5432

    @field_validator(
        "invite_word",
        "admin_key",
        "wcl_client_id",
        "wcl_client_secret",
        "blizzard_client_id",
        "blizzard_client_secret",
        "guild_name",
        "raid_helper_key",
        "discord_server_id",
        "discord_bot_token",
        "discord_category_10",
        "discord_category_20",
        "discord_category_40",
        "discord_user_id",
        "site_url",
        mode="before",
    )
    @classmethod
    def empty_means_disabled(cls, value: str | None) -> str | None:
        return value or None

    @field_validator("site_url")
    @classmethod
    def without_slash(cls, value: str | None) -> str | None:
        return value.rstrip("/") if value else None

    @field_validator("invite_word")
    @classmethod
    def not_a_page(cls, value: str | None) -> str | None:
        if value in PAGES:
            raise ValueError("INVITE_WORD is already a page of the app")
        return value

    @property
    def discord_categories(self) -> dict[int, str | None]:
        return {
            10: self.discord_category_10,
            20: self.discord_category_20,
            40: self.discord_category_40,
        }

    @property
    def database_url(self) -> str:
        return (
            f"postgresql+psycopg://{self.postgres_user}:{self.postgres_password}"
            f"@{self.postgres_host}:{self.postgres_port}/{self.postgres_db}"
        )


settings = Settings()
