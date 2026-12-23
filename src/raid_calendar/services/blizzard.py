"""Read the gear, talents and stats of a character from Blizzard's API.

A normal REST API: each part of the character has its own address. WoW Forever is not in the
official documentation, so everything here comes from looking at real answers, and any part
except the profile and the gear can be missing.
"""

import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from urllib.parse import quote

import httpx

from raid_calendar.core.config import settings
from raid_calendar.schemas.sheet import (
    SheetData,
    SheetItem,
    SheetSet,
    Talent,
    TalentBuild,
    TalentTree,
)

TOKEN_URL = "https://oauth.battle.net/token"
API = "https://eu.api.blizzard.com"
PROFILE = "profile-forever-eu"  # characters
STATIC = "static-forever-eu"  # items: the same for everyone

PORTRAITS = ("main-raw", "main-sd-raw")  # whole body, without background
NOT_COUNTED = {"SHIRT", "TABARD"}  # worn for looks, so they don't count for the item level

# Written like in the addresses of Warcraft Logs
RULESETS = {1: "pvp", 2: "normal", 3: "roleplay", 15: "roleplay-pvp"}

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
    avatar_url: str | None
    portrait_url: str | None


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
            return CharacterAnswer(
                data=data,
                avatar_url=find_asset(media, "avatar", "avatar-sd"),
                portrait_url=find_asset(media, *PORTRAITS),
            )
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError) as error:
        raise BlizzardError("Blizzard is not answering") from error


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


def find_asset(media: dict, *keys: str) -> str | None:
    """The first of these pictures that exists."""
    assets = {asset["key"]: asset["value"] for asset in media.get("assets") or []}
    return next((assets[key] for key in keys if key in assets), None)


def parse_character(profile: dict, equipment: dict, talents: dict, statistics: dict) -> SheetData:
    return SheetData(
        name=" ".join(filter(None, [profile["name"], profile.get("surname")])),
        level=profile["level"],
        race=profile["race"]["name"],
        guild=(profile.get("guild") or {}).get("name"),
        ruleset=RULESETS.get((profile.get("ruleset") or {}).get("id")),
        item_level=None,
        items=[parse_item(item) for item in equipment.get("equipped_items") or []],
        sets=[
            SheetSet(
                name=item_set["display_string"],
                active_effects=[
                    effect["display_string"]
                    for effect in item_set.get("effects") or []
                    if effect.get("is_active")
                ],
            )
            for item_set in equipment.get("equipped_item_sets") or []
        ],
        builds=[parse_build(group) for group in talents.get("specialization_groups") or []],
        power_name=(statistics.get("power_type") or {}).get("name", ""),
        stats=parse_stats(statistics),
    )


def parse_item(item: dict) -> SheetItem:
    stats = [stat["display"]["display_string"] for stat in item.get("stats") or []]
    if "weapon" in item:
        weapon = item["weapon"]
        stats = [
            f"{weapon['damage']['display_string']}, {weapon['attack_speed']['display_string']}",
            weapon["dps"]["display_string"],
            *stats,
        ]
    if "armor" in item:
        stats = [item["armor"]["display"]["display_string"], *stats]
    # Cloaks say "Cloth" and rings "Miscellaneous": the game hides it, and so do we
    is_hidden = item.get("is_subclass_hidden", False)
    return SheetItem(
        slot=item["slot"]["type"],
        item_id=item["item"]["id"],
        name=item["name"],
        quality=item["quality"]["type"],
        kind=(item["inventory_type"] if is_hidden else item["item_subclass"])["name"],
        stats=stats,
        effects=[spell["description"] for spell in item.get("spells") or []],
        enchants=[
            enchant["display_string"].removeprefix("Enchanted: ")
            for enchant in item.get("enchantments") or []
        ],
    )


def parse_build(group: dict) -> TalentBuild:
    return TalentBuild(
        is_active=group.get("is_active", False),
        trees=[
            TalentTree(
                name=tree["specialization_name"],
                points=tree.get("spent_points", 0),
                talents=[
                    Talent(
                        id=talent["talent"]["id"],
                        name=talent["talent"]["name"],
                        rank=talent["talent_rank"],
                        description=(talent.get("spell_tooltip") or {}).get("description") or "",
                    )
                    for talent in tree.get("talents") or []
                ],
            )
            for tree in group.get("specializations") or []
        ],
    )


def parse_stats(statistics: dict) -> dict[str, float]:
    stats = {}
    for name, path in STATS.items():
        value = statistics
        for key in path:
            value = value.get(key) if isinstance(value, dict) else None
        if isinstance(value, int | float):
            stats[name] = value
    return stats
