"""The channels of Discord where the raids are announced. Our own bot creates and deletes them.

It is only a key: there is no other program running. It must never touch a channel that the website
has not created, so every change needs the ID that we saved when creating it.
"""

from zoneinfo import ZoneInfo

import httpx

from raid_calendar.core.config import settings
from raid_calendar.core.instances import INSTANCES
from raid_calendar.models import Raid

API = "https://discord.com/api/v10"
TEXT_CHANNEL = 0
UNKNOWN_CHANNEL = 10003  # their code for a channel that does not exist

# Without accents, so that Discord keeps the name exactly as we send it
DAYS = ("lun", "mar", "mie", "jue", "vie", "sab", "dom")
MONTHS = ("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")


class DiscordError(Exception):
    """Discord did not do what we asked."""


class TooManyChangesError(DiscordError):
    """Discord wants us to wait. It allows two new names per channel every ten minutes."""


def is_configured() -> bool:
    return None not in (
        settings.discord_bot_token,
        settings.discord_server_id,
        *settings.discord_categories.values(),
    )


def ask(method: str, path: str, body: dict | list | None = None) -> dict | None:
    """Send a request. None means that the channel does not exist."""
    headers = {
        "Authorization": f"Bot {settings.discord_bot_token}",
        "User-Agent": "DiscordBot (https://github.com/zellorz/raid-calendar, 1.0)",
    }
    try:
        response = httpx.request(method, API + path, json=body, headers=headers, timeout=15)
        data = response.json() if response.content else {}
    except (httpx.HTTPError, ValueError) as error:
        raise DiscordError(f"{method} {path}: {error!r}") from error
    if response.is_success:
        return data
    code = data.get("code") if isinstance(data, dict) else None
    # Any other 404, or a channel that we cannot see, is not a deleted channel
    if response.status_code == 404 and code == UNKNOWN_CHANNEL:
        return None
    kind = TooManyChangesError if response.status_code == 429 else DiscordError
    raise kind(f"{method} {path}: {response.status_code} {response.text[:200]}")


def category_of(raid: Raid) -> str | None:
    return settings.discord_categories[INSTANCES[raid.instance].size]


def channel_name(raid: Raid) -> str:
    """When the raid is: "vie-25-dic-22h", or "vie-25-dic-21h30"."""
    start = raid.starts_at.astimezone(ZoneInfo(settings.timezone))
    minutes = f"{start.minute:02}" if start.minute else ""
    return f"{DAYS[start.weekday()]}-{start.day}-{MONTHS[start.month - 1]}-{start.hour}h{minutes}"


def create_channel(name: str, category: str | None) -> dict:
    """Without permissions of its own, it takes the ones of its category."""
    body = {"name": name, "type": TEXT_CHANNEL, "parent_id": category}
    data = ask("POST", f"/guilds/{settings.discord_server_id}/channels", body)
    if not data or "id" not in data:
        raise DiscordError(f"The channel was not created: {str(data)[:200]}")
    return data


def sort_channels(channels: list[tuple[Raid, dict]]) -> None:
    """Leave the channels of each category in the order of their raids."""
    by_category: dict[str | None, list[dict]] = {}
    for raid, channel in sorted(channels, key=lambda pair: (pair[0].starts_at, pair[0].id)):
        by_category.setdefault(category_of(raid), []).append(channel)
    for group in by_category.values():
        places = [(channel.get("position", 0), int(channel["id"])) for channel in group]
        if places == sorted(places):
            continue
        first = min(position for position, _ in places)
        ask(
            "PATCH",
            f"/guilds/{settings.discord_server_id}/channels",
            [{"id": channel["id"], "position": first + n} for n, channel in enumerate(group)],
        )
