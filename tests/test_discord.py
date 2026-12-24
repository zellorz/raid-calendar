"""How we talk to Discord, and the command that checks the setup."""

import httpx
import pytest
from test_raid_helper import discord  # noqa: F401

from raid_calendar import check_discord
from raid_calendar.services import discord as api
from raid_calendar.services import raid_helper
from raid_calendar.services.discord import DiscordError, TooManyChangesError


def test_only_an_unknown_channel_counts_as_deleted(monkeypatch):
    def answer(status: int, body: dict | None = None) -> None:
        response = httpx.Response(status, json=body) if body else httpx.Response(status)
        monkeypatch.setattr(httpx, "request", lambda *args, **options: response)

    answer(204)
    assert api.ask("PATCH", "/guilds/1/channels", []) == {}
    answer(404, {"code": 10003, "message": "Unknown Channel"})
    assert api.ask("GET", "/channels/1") is None
    for status, code in ((404, 10004), (403, 50001), (401, 0)):
        answer(status, {"code": code})
        with pytest.raises(DiscordError):
            api.ask("GET", "/channels/1")
    answer(429, {"retry_after": 300, "global": False})
    with pytest.raises(TooManyChangesError):
        api.ask("PATCH", "/channels/1", {"name": "x"})


def test_check_command_leaves_nothing_behind(discord, monkeypatch, capsys):  # noqa: F811
    overwrites = [{"id": "1", "allow": "0", "deny": "1024"}]

    def ask(method, path, body=None):
        if path == "/applications/@me":
            return {"id": "77", "name": "Raids"}
        if path == "/guilds/1":
            return {"id": "1", "name": "Dragones"}
        if method == "GET" and path in ("/channels/10", "/channels/20", "/channels/40"):
            return {"type": 4, "name": "Raids", "permission_overwrites": overwrites}
        if method == "POST":
            body = body | {"permission_overwrites": overwrites}
        return discord.ask_discord(method, path, body)

    monkeypatch.setattr(api, "ask", ask)
    assert check_discord.main() == 0
    printed = capsys.readouterr().out
    assert "!!" not in printed
    assert "Everything is ready" in printed
    assert (discord.channels, discord.events) == ({}, {})

    # Something fails halfway: the test channel goes away too
    monkeypatch.setattr(raid_helper, "ask", lambda *args: {"status": "failed"})
    assert check_discord.main() == 1
    assert discord.channels == {}
    monkeypatch.setattr(check_discord.settings, "discord_category_20", None)
    assert check_discord.main() == 1
    assert "DISCORD_CATEGORY_20" in capsys.readouterr().out
