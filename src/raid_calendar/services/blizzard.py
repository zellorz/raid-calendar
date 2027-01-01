"""Read the gear, talents and stats of a character from Blizzard's API.

A normal REST API: each part of the character has its own address. WoW Forever is not in the
official documentation, so everything here comes from looking at real answers, and any part
except the profile and the gear can be missing.
"""

import logging
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from urllib.parse import quote

import httpx

from raid_calendar.core.config import settings
from raid_calendar.models.enums import WowClass
from raid_calendar.schemas.sheet import (
    ItemSet,
    SheetData,
    SheetItem,
    Talent,
    TalentBuild,
    TalentTree,
)

logger = logging.getLogger("uvicorn.error")

TOKEN_URL = "https://oauth.battle.net/token"
API = "https://eu.api.blizzard.com"
PROFILE = "profile-forever-eu"  # characters
STATIC = "static-forever-eu"  # items: the same for everyone

ONYXIA_KILLS = 1098  # the only raid boss of Forever with a statistic
PORTRAITS = ("main-raw", "main-sd-raw")  # whole body, without background
NOT_COUNTED = {"SHIRT", "TABARD", "AMMO"}  # they don't count for the item level

# Written like in the addresses of Warcraft Logs
RULESETS = {1: "pvp", 2: "normal", 3: "roleplay", 15: "roleplay-pvp"}

# In the guild, classes come only as a number
CLASSES = {
    1: WowClass.WARRIOR,
    2: WowClass.PALADIN,
    3: WowClass.HUNTER,
    4: WowClass.ROGUE,
    5: WowClass.PRIEST,
    7: WowClass.SHAMAN,
    8: WowClass.MAGE,
    9: WowClass.WARLOCK,
    11: WowClass.DRUID,
}

# Our name for each stat, and where it is in the answer
STATS = {
    "health": ("health",),
    "power": ("power",),
    "strength": ("strength", "effective"),
    "agility": ("agility", "effective"),
    "stamina": ("stamina", "effective"),
    "intellect": ("intellect", "effective"),
    "spirit": ("spirit", "effective"),
    "spell_power": ("spell_power",),
    "spell_healing": ("spell_healing",),
    "spell_hit": ("spell_hit", "value"),
    "spell_crit": ("spell_crit", "value"),
    "spell_haste": ("spell_haste", "value"),
    "mana_regen": ("mana_regen",),
    "mana_regen_combat": ("mana_regen_combat",),
    "attack_power": ("attack_power",),
    "melee_hit": ("melee_hit", "value"),
    "melee_crit": ("melee_crit", "value"),
    "melee_haste": ("melee_haste", "value"),
    "ranged_attack_power": ("ranged_attack_power",),
    "ranged_hit": ("ranged_hit", "value"),
    "ranged_crit": ("ranged_crit", "value"),
    "ranged_haste": ("ranged_haste", "value"),
    "armor": ("armor", "effective"),
    "defense": ("defense", "effective"),
    "dodge": ("dodge", "value"),
    "parry": ("parry", "value"),
    "block": ("block", "value"),
    "fire_resistance": ("fire_resistance", "effective"),
    "frost_resistance": ("frost_resistance", "effective"),
    "nature_resistance": ("nature_resistance", "effective"),
    "shadow_resistance": ("shadow_resistance", "effective"),
    "arcane_resistance": ("arcane_resistance", "effective"),
}


# Items give rating points, but the game shows percentages. The stats of the character have both,
# so the exchange rate comes from there: any of these does
RATINGS = {
    "HIT_RATING": ("spell_hit", "melee_hit", "ranged_hit"),
    "CRIT_RATING": ("spell_crit", "melee_crit", "ranged_crit"),
    "HASTE_RATING": ("spell_haste", "melee_haste", "ranged_haste"),
    "DODGE_RATING": ("dodge",),
    "PARRY_RATING": ("parry",),
    "BLOCK_RATING": ("block",),
}
# Points for a 1% at level 60, for when the character has none to compare
RATES_AT_60 = {"HIT_RATING": 10.0, "CRIT_RATING": 14.0}


class BlizzardError(Exception):
    """The character cannot be read. The message explains why."""


# The token lasts a day, so it is kept in memory and shared by all requests
_token: str | None = None
_token_expires_at = 0.0


def is_configured() -> bool:
    return bool(settings.blizzard_client_id and settings.blizzard_client_secret)


def _get_token(client: httpx.Client) -> str:
    global _token, _token_expires_at
    if _token is None or time.monotonic() >= _token_expires_at:
        response = client.post(
            TOKEN_URL,
            data={"grant_type": "client_credentials"},
            auth=(settings.blizzard_client_id or "", settings.blizzard_client_secret or ""),
        )
        if response.status_code in (400, 401, 403):
            raise BlizzardError("Blizzard rejected our credentials")
        data = response.raise_for_status().json()
        _token = data["access_token"]
        _token_expires_at = time.monotonic() + data.get("expires_in", 3600) - 60
    return _token


def _get(client: httpx.Client, path: str, namespace: str) -> dict | None:
    """Ask for one address. None means that Blizzard doesn't have it."""
    global _token
    response = client.get(
        f"{API}{path}",
        params={"namespace": namespace, "locale": "en_US"},
        headers={"Authorization": f"Bearer {_get_token(client)}"},
    )
    if response.status_code == 401:
        _token = None  # ask for a new one next time
        raise BlizzardError("Blizzard rejected our credentials")
    if response.status_code == 404:
        return None
    return response.raise_for_status().json()


def slug(name: str) -> str:
    """ "Nerissa Vale" is "nerissa-vale" in the addresses."""
    words = unicodedata.normalize("NFC", name).lower().replace("-", " ").split()
    return "-".join(words)


@dataclass(frozen=True)
class CharacterAnswer:
    data: SheetData  # still without the icons and levels of the items
    portrait_url: str | None
    onyxia_killed_at: datetime | None  # last time


def fetch_character(name: str) -> CharacterAnswer:
    """Return what Blizzard knows about a character."""
    if "-" not in slug(name):
        raise BlizzardError("The character needs its surname")
    path = f"/profile/wow/character/{quote(slug(name), safe='')}"
    try:
        with httpx.Client(timeout=20) as client:
            profile = _get(client, path, PROFILE)
            equipment = _get(client, f"{path}/equipment", PROFILE) if profile else None
            if profile is None or equipment is None:
                raise BlizzardError("Blizzard does not have this character")
            media = _get(client, f"{path}/character-media", PROFILE) or {}
            data = parse_character(
                profile,
                equipment,
                talents=_get(client, f"{path}/specializations", PROFILE) or {},
                statistics=_get(client, f"{path}/statistics", PROFILE) or {},
            )
            data.title = fetch_title(client, path, data.name)
            return CharacterAnswer(
                data=data,
                portrait_url=find_asset(media, *PORTRAITS),
                onyxia_killed_at=fetch_onyxia_kill(client, path),
            )
    except httpx.HTTPError as error:
        logger.warning("Blizzard failed for %s: %r", name, error)
        raise BlizzardError("Blizzard is not answering") from error
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        # It answered, but not what we expected: that one is for us to fix
        logger.exception("Could not understand the character %s", name)
        raise BlizzardError("Blizzard sent something unexpected") from error


def fetch_identity(name: str) -> tuple[str, WowClass]:
    """The name of a character, as it is written in the game, and its class."""
    if "-" not in slug(name):
        raise BlizzardError("The character needs its surname")
    try:
        with httpx.Client(timeout=10) as client:
            path = f"/profile/wow/character/{quote(slug(name), safe='')}"
            profile = _get(client, path, PROFILE)
    except httpx.HTTPError as error:
        logger.warning("Blizzard failed for %s: %r", name, error)
        raise BlizzardError("Blizzard is not answering") from error
    if profile is None:
        raise BlizzardError("Blizzard does not have this character")
    try:
        full_name = " ".join(filter(None, [profile["name"], profile.get("surname")]))
        return full_name, WowClass(profile["character_class"]["name"].lower())
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        logger.exception("Could not understand the character %s", name)
        raise BlizzardError("Blizzard sent something unexpected") from error


def fetch_title(client: httpx.Client, path: str, name: str) -> str | None:
    """Only a detail: a problem here must not spoil the rest."""
    try:
        return parse_title(_get(client, f"{path}/titles", PROFILE) or {}, name)
    except (httpx.HTTPError, ValueError) as error:
        logger.warning("Could not read the title of %s: %r", name, error)
        return None


def fetch_onyxia_kill(client: httpx.Client, path: str) -> datetime | None:
    """Also only a detail. It completes the saves when nobody uploaded a log."""
    try:
        return parse_onyxia_kill(_get(client, f"{path}/achievements/statistics", PROFILE) or {})
    except (httpx.HTTPError, ValueError) as error:
        logger.warning("Could not read the kills of %s: %r", path, error)
        return None


def fetch_portrait(name: str) -> str | None:
    """Return only the address of the picture. For guests, who have no sheet."""
    if "-" not in slug(name):
        return None
    path = f"/profile/wow/character/{quote(slug(name), safe='')}/character-media"
    try:
        with httpx.Client(timeout=20) as client:
            return find_asset(_get(client, path, PROFILE) or {}, *PORTRAITS)
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError) as error:
        raise BlizzardError("Blizzard is not answering") from error


@dataclass(frozen=True)
class GuildMember:
    id: int
    name: str
    wow_class: WowClass | None  # None: one that we don't know
    level: int


@dataclass(frozen=True)
class GuildAnswer:
    name: str
    founded_at: datetime | None
    colors: dict[str, str]
    emblem_url: str | None
    members: list[GuildMember]


def fetch_guild(name: str) -> GuildAnswer:
    """The guild with everyone in it. Its activity and achievements exist, but empty."""
    path = f"/data/wow/guild/{quote(slug(name), safe='')}"
    try:
        with httpx.Client(timeout=20) as client:
            guild = _get(client, path, PROFILE)
            roster = _get(client, f"{path}/roster", PROFILE) if guild else None
            if guild is None or roster is None:
                raise BlizzardError("Blizzard does not have this guild")
            emblem = dig(guild, "crest", "emblem", "id")
            media = emblem is not None and _get(
                client, f"/data/wow/media/guild-crest/emblem/{emblem}", STATIC
            )
            return parse_guild(guild, roster, media or {})
    except httpx.HTTPError as error:
        logger.warning("Blizzard failed for the guild: %r", error)
        raise BlizzardError("Blizzard is not answering") from error
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        logger.exception("Could not understand the guild")
        raise BlizzardError("Blizzard sent something unexpected") from error


def parse_guild(guild: dict, roster: dict, media: dict) -> GuildAnswer:
    members = [parse_member(member["character"]) for member in dig_list(roster, "members")]
    # Who is missing leaves the website, so half an answer is worse than none
    if len(members) * 2 <= (dig(guild, "member_count") or 0) or not members:
        raise BlizzardError("Blizzard sent an incomplete guild")
    moment = dig(guild, "created_timestamp")
    colors = {
        part: "#{r:02x}{g:02x}{b:02x}".format(**color)
        for part in ("background", "border", "emblem")
        if (color := dig(guild, "crest", part, "color", "rgba"))
    }
    return GuildAnswer(
        name=guild["name"],
        founded_at=datetime.fromtimestamp(moment / 1000, UTC) if moment else None,
        colors=colors,
        emblem_url=find_asset(media, "image"),
        members=members,
    )


def parse_member(character: dict) -> GuildMember:
    return GuildMember(
        id=character["id"],
        name=" ".join(filter(None, [character["name"], character.get("surname")])),
        wow_class=CLASSES.get(dig(character, "playable_class", "id")),
        level=character["level"],
    )


def fetch_items(item_ids: list[int]) -> dict[int, tuple[str | None, int | None]]:
    """Return the icon and the level of each item. The ones that fail are left out."""

    def fetch(item_id: int) -> tuple[str | None, int | None] | None:
        try:
            media = _get(client, f"/data/wow/media/item/{item_id}", STATIC) or {}
            item = _get(client, f"/data/wow/item/{item_id}", STATIC) or {}
            return find_asset(media, "icon"), item.get("level")
        except (BlizzardError, httpx.HTTPError, ValueError, KeyError, AttributeError):
            return None

    if not item_ids:
        return {}
    with httpx.Client(timeout=20) as client, ThreadPoolExecutor(max_workers=8) as pool:
        found = zip(item_ids, pool.map(fetch, item_ids), strict=True)
        return {item_id: info for item_id, info in found if info is not None}


QUALITIES = ["POOR", "COMMON", "UNCOMMON", "RARE", "EPIC", "LEGENDARY", "ARTIFACT", "HEIRLOOM"]


def fetch_item_details(item_ids: list[int]) -> dict[int, dict]:
    """All that we show of each item. The ones that fail are left out."""

    def fetch(item_id: int) -> dict | None:
        try:
            item = _get(client, f"/data/wow/item/{item_id}", STATIC)
            if item is None:
                return None
            media = _get(client, f"/data/wow/media/item/{item_id}", STATIC) or {}
            return parse_details(item) | {"icon": find_asset(media, "icon")}
        except (BlizzardError, httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
            logger.warning("No details of the item %s", item_id, exc_info=True)
            return None

    if not item_ids:
        return {}
    with httpx.Client(timeout=20) as client, ThreadPoolExecutor(max_workers=8) as pool:
        found = zip(item_ids, pool.map(fetch, item_ids), strict=True)
        return {item_id: details for item_id, details in found if details is not None}


def parse_details(item: dict) -> dict:
    """The stats come in a preview, which is like the items that a character wears."""
    whole = item | (item.get("preview_item") or {})
    whole |= {"item": {"id": item["id"]}, "slot": {"type": ""}}
    parsed = parse_item(whole, {})
    place = dig(whole, "inventory_type", "name") or ""
    return {
        "name": parsed.name,
        "quality": QUALITIES.index(parsed.quality) if parsed.quality in QUALITIES else 1,
        "level": item.get("level"),
        # A recipe or a token is not worn anywhere
        "slot": "" if place == "Non-equippable" else place,
        "kind": parsed.kind,
        "stats": parsed.stats,
        "bonuses": parsed.bonuses,
        "effects": parsed.effects,
    }


def dig(data: object, *keys: str) -> Any:
    """data["a"]["b"], but None if anything is missing on the way."""
    for key in keys:
        data = data.get(key) if isinstance(data, dict) else None
    return data


def dig_list(data: object, *keys: str) -> list:
    found = dig(data, *keys)
    return found if isinstance(found, list) else []


def texts(data: object, name: str, *keys: str) -> list[str]:
    """The same text of each thing in a list, without the ones that don't have it."""
    found = (dig(thing, *keys) for thing in dig_list(data, name))
    return [text for text in found if text]


def find_asset(media: dict, *keys: str) -> str | None:
    """The first of these pictures that exists."""
    assets = {dig(asset, "key"): dig(asset, "value") for asset in dig_list(media, "assets")}
    return next((assets[key] for key in keys if assets.get(key)), None)


def parse_character(profile: dict, equipment: dict, talents: dict, statistics: dict) -> SheetData:
    """Keep what we show. Blizzard leaves out fields without warning: a sheet with something
    missing is better than no sheet, so only the name and the level are required."""
    rates = parse_rates(statistics, profile["level"])
    return SheetData(
        name=" ".join(filter(None, [profile["name"], profile.get("surname")])),
        level=profile["level"],
        race=dig(profile, "race", "name") or "",
        gender=dig(profile, "gender", "type") or "",
        guild=dig(profile, "guild", "name"),
        ruleset=RULESETS.get(dig(profile, "ruleset", "id")),
        item_level=None,
        items=[
            parse_item(item, rates)
            for item in dig_list(equipment, "equipped_items")
            if dig(item, "slot", "type") and dig(item, "item", "id")
        ],
        builds=[parse_build(group) for group in dig_list(talents, "specialization_groups")],
        power_name=dig(statistics, "power_type", "name") or "",
        stats=parse_stats(statistics),
    )


def parse_title(titles: dict, name: str) -> str | None:
    """The title in use, already with the name in its place."""
    text = dig(titles, "active_title", "display_string")
    return text.replace("{name}", name) if isinstance(text, str) and "{name}" in text else None


def parse_rates(statistics: dict, level: int) -> dict[str, float]:
    """How many points of each rating make a 1%."""
    rates = dict(RATES_AT_60) if level == 60 else {}
    for rating, stats in RATINGS.items():
        for stat in stats:
            points = dig(statistics, stat, "rating_normalized")
            percent = dig(statistics, stat, "rating_bonus")
            if points and percent:
                rates[rating] = points / percent
                break
    return rates


def stat_text(stat: dict, rates: dict[str, float]) -> str | None:
    rate = rates.get(dig(stat, "type", "type"))
    value, name = dig(stat, "value"), dig(stat, "type", "name")
    if rate and name and isinstance(value, int | float):
        return f"{round(value / rate, 1):+g}% {name}"
    return dig(stat, "display", "display_string")


def parse_onyxia_kill(statistics: dict) -> datetime | None:
    for category in dig_list(statistics, "categories"):
        for group in dig_list(category, "sub_categories"):
            for stat in dig_list(group, "statistics"):
                moment = dig(stat, "last_updated_timestamp")
                if dig(stat, "id") == ONYXIA_KILLS and dig(stat, "quantity") and moment:
                    return datetime.fromtimestamp(moment / 1000, UTC)
    return None


def parse_set(item_set: dict) -> ItemSet:
    return ItemSet(
        name=item_set["display_string"],
        active_effects=[
            effect["display_string"]
            for effect in dig_list(item_set, "effects")
            if dig(effect, "is_active") and dig(effect, "display_string")
        ],
    )


def parse_item(item: dict, rates: dict[str, float]) -> SheetItem:
    damage = [
        dig(item, "weapon", "damage", "display_string"),
        dig(item, "weapon", "attack_speed", "display_string"),
    ]
    stats = [
        dig(item, "armor", "display", "display_string"),
        ", ".join(filter(None, damage)),
        dig(item, "weapon", "dps", "display_string"),
    ]
    bonuses = []
    for stat in dig_list(item, "stats"):
        is_green = dig(stat, "is_equip_bonus") or dig(stat, "display", "color", "r") == 0
        (bonuses if is_green else stats).append(stat_text(stat, rates))
    # Cloaks say "Cloth" and rings "Miscellaneous": the game hides it, and so do we
    kind = "inventory_type" if item.get("is_subclass_hidden") else "item_subclass"
    enchants = [
        dig(enchant, "display_string")
        for enchant in dig_list(item, "enchantments")
        if dig(enchant, "enchantment_slot", "type") != "TEMPORARY"  # oils and sharpening stones
    ]
    return SheetItem(
        slot=item["slot"]["type"],
        item_id=item["item"]["id"],
        name=item.get("name") or f"Item {item['item']['id']}",
        quality=dig(item, "quality", "type") or "COMMON",
        kind=dig(item, kind, "name") or "",
        stats=[stat for stat in stats if stat],
        bonuses=[bonus for bonus in bonuses if bonus],
        effects=texts(item, "spells", "description"),
        enchants=[enchant.removeprefix("Enchanted: ") for enchant in enchants if enchant],
        item_set=parse_set(item["set"]) if dig(item, "set", "display_string") else None,
    )


def parse_build(group: dict) -> TalentBuild:
    trees = []
    for tree in dig_list(group, "specializations"):
        talents = [
            Talent(
                id=talent["talent"]["id"],
                name=dig(talent, "talent", "name")
                or dig(talent, "spell_tooltip", "spell", "name")
                or "",
                rank=dig(talent, "talent_rank") or 1,
                description=dig(talent, "spell_tooltip", "description") or "",
            )
            for talent in dig_list(tree, "talents")
            if dig(talent, "talent", "id")
        ]
        name = dig(tree, "specialization_name") or dig(tree, "specialization", "name")
        if name:
            points = dig(tree, "spent_points") or sum(talent.rank for talent in talents)
            trees.append(TalentTree(name=name, points=points, talents=talents))
    return TalentBuild(is_active=bool(dig(group, "is_active")), trees=trees)


def parse_stats(statistics: dict) -> dict[str, float]:
    found = {name: dig(statistics, *path) for name, path in STATS.items()}
    return {name: value for name, value in found.items() if isinstance(value, int | float)}
