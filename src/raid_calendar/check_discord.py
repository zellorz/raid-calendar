"""Check that the bot, the categories and Raid-Helper are ready, trying everything for real.

It creates a channel in each category, uses it and deletes it. Nothing of a raid is touched.
Run it with: docker compose exec app python -m raid_calendar.check_discord
"""

import sys
import time
from datetime import UTC, datetime, timedelta

from raid_calendar.core.config import settings
from raid_calendar.models.specs import SPECS
from raid_calendar.services import discord, raid_helper
from raid_calendar.services.discord import DiscordError
from raid_calendar.services.raid_helper import RaidHelperError

CATEGORY = 4
PERMISSIONS = 1024 + 16  # View Channels and Manage Channels


def step(text: str) -> None:
    print(f"  ok  {text}", flush=True)


def missing_settings() -> list[str]:
    needed = {
        "RAID_HELPER_KEY": settings.raid_helper_key,
        "DISCORD_SERVER_ID": settings.discord_server_id,
        "DISCORD_BOT_TOKEN": settings.discord_bot_token,
        "DISCORD_USER_ID": settings.discord_user_id,
        **{f"DISCORD_CATEGORY_{n}": value for n, value in settings.discord_categories.items()},
    }
    return [name for name, value in needed.items() if value is None]


def check_bot() -> None:
    app = discord.ask("GET", "/applications/@me") or {}
    step(f"The token works: {app.get('name')}")
    try:
        server = discord.ask("GET", f"/guilds/{settings.discord_server_id}") or {}
    except DiscordError:
        print(
            "\nThe bot is not in the server. Open this link to add it, and run this again:\n"
            f"https://discord.com/oauth2/authorize?client_id={app.get('id')}&scope=bot"
            f"&permissions={PERMISSIONS}&guild_id={settings.discord_server_id}"
        )
        raise
    step(f"The bot is in the server: {server.get('name')}")


def check_category(size: str, category_id: str, check_all: bool) -> None:
    category = discord.ask("GET", f"/channels/{category_id}")
    if category is None or category.get("type") != CATEGORY:
        raise DiscordError(f"DISCORD_CATEGORY_{size} is not the ID of a category")
    print(f"\nCategory {category['name']} ({size})")
    channel = discord.create_channel("prueba-raids", category_id)
    event_id = None
    try:
        step("Channel created")
        same = channel.get("permission_overwrites") == category.get("permission_overwrites")
        if same:
            step("It has the permissions of its category")
        else:
            print("  !!  Its permissions are not the ones of its category. Tell Claude")
        time.sleep(raid_helper.SETTLE)
        event_id = check_event(channel["id"], check_all)
        discord.ask("PATCH", f"/channels/{channel['id']}", {"name": "prueba-raids-2"})
        step("Channel renamed")
    finally:
        raid_helper.delete_channel(channel["id"], event_id)
    step("Channel deleted")


def check_event(channel_id: str, check_all: bool) -> str:
    start = int((datetime.now(UTC) + timedelta(days=1)).timestamp())
    data = raid_helper.ask(
        "POST",
        f"/servers/{settings.discord_server_id}/channels/{channel_id}/event",
        {
            "leaderId": settings.discord_user_id,
            "templateId": raid_helper.TEMPLATE,
            "date": str(start),
            "time": str(start),
            "title": "Prueba",
            "description": "Se borra sola",
        },
    )
    event_id = ((data or {}).get("event") or data or {}).get("id")
    if not event_id:
        raise RaidHelperError(f"The event was not created: {str(data)[:200]}")
    step("Raid-Helper can write in it")
    if not check_all:
        return str(event_id)

    path = f"/events/{event_id}"
    raid_helper.ask("PATCH", path, {"startTime": start + 3600})
    event = raid_helper.ask("GET", path) or {}
    if int(event.get("startTime") or 0) != start + 3600:
        print("  !!  The time of the event did not change. Tell Claude")
    else:
        step("The time of the event can change")

    wrong = []
    for number, (_, spot, spec) in enumerate(SPECS):
        class_name = spot.title()
        name = f"Prueba {number}"
        body = {"isFake": True, "name": name, "className": class_name, "specName": spec}
        try:
            entries = raid_helper.read_entries(raid_helper.ask("POST", f"{path}/signups", body))
            if (name, class_name, spec) not in [
                (entry.name, entry.class_name, entry.spec_name) for entry in entries
            ]:
                wrong.append(spec)
        except RaidHelperError as error:
            wrong.append(f"{spec} ({error})")
    if wrong:
        print(f"  !!  Raid-Helper does not take these specs. Tell Claude: {', '.join(wrong)}")
    else:
        step(f"The {len(SPECS)} specs can sign up")
    return str(event_id)


def main() -> int:
    if missing := missing_settings():
        print(f"Missing in .env: {', '.join(missing)}")
        return 1
    try:
        check_bot()
        checked: set[str] = set()
        for size, category_id in settings.discord_categories.items():
            if category_id not in checked:
                check_category(str(size), category_id, check_all=not checked)
                checked.add(category_id)
    except (DiscordError, RaidHelperError) as error:
        print(f"\n  XX  {error}")
        return 1
    print("\nEverything is ready.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
