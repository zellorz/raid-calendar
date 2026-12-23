"""Rebuild our copy of the item levels, boss loot and talent trees, after a patch of the game.

Blizzard's API doesn't have them: half of the items are missing and the talents come without
their place in the tree. The wowsims project reads them from the files of the game.

    git clone --depth 1 https://github.com/wowsims/forever.git /tmp/wowsims
    uv run python scripts/update_game_data.py /tmp/wowsims
"""

import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).parent.parent
ITEM_LEVELS = ROOT / "src/raid_calendar/data/item_levels.json"
LOOT = ROOT / "src/raid_calendar/data/boss_loot.json"
TALENTS = ROOT / "frontend/src/data/talents.json"
CLASSES = "druid hunter mage paladin priest rogue shaman warlock warrior".split()


# Where wowsims writes something else than the name of the boss
BOSS_OF = {
    "Bandalar, Summit Guardian": "Bandalar",
    "Vaelorian": "Time-Lost Battalion",
    "Kathris": "Kathris the Haunted",
    "Valdrus Blackthorne": "The Wild King",
    "Ravus": "Ravus and Darlissa",
    "Darlissa": "Ravus and Darlissa",
    "Del'lynar's Effects": "Del'lynar Songwood",
    "Cache of the Warden": "Sonya Darkhallow",
}
RAID_ZONES = {2159, 16597, 16871}
SLOTS = (
    " Head Neck Shoulder Back Chest Wrist Hands Waist Legs Feet Ring Trinket Weapon Ranged"
).split(" ")
ARMOR = ["", "Cloth", "Leather", "Mail", "Plate"]
WEAPON_NAMES = [
    "",
    "Axe",
    "Dagger",
    "Fist Weapon",
    "Mace",
    "Off Hand",
    "Polearm",
    "Shield",
    "Staff",
    "Sword",
]
TIER_SETS = range(280450, 281004)


def read(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def write(path: Path, data: object) -> None:
    text = json.dumps(data, separators=(",", ":"), ensure_ascii=False)
    path.write_text(text + "\n", encoding="utf-8")


# Some numbers of a text grow with the stats and talents of whoever reads it, and come as formulas.
# Here nobody is reading it, so all of that is zero, except the level and a weapon of speed 3
READER = {"PL": 60, "mws": 3}
OPERATIONS = {
    "+": lambda *n: sum(n),
    "*": lambda *n: math.prod(n),
    "-": lambda a, b=None: -a if b is None else a - b,
    "/": lambda a, b: a / b if b else 0,
    "=": lambda a, b: a == b,
    "or": lambda *n: any(n),
    "and": lambda *n: all(n),
    "floor": math.floor,
    "ceil": math.ceil,
    "round": round,
    "abs": abs,
    ">": lambda a, b: a > b,
    "<": lambda a, b: a < b,
    ">=": lambda a, b: a >= b,
    "<=": lambda a, b: a <= b,
    "not": lambda a: not a,
    "min": min,
    "max": max,
    "cond": lambda condition, yes, no: yes if condition else no,
}

# These come without their number. Better to say it in words than to say zero
MISSING_NUMBERS = {
    "all enemies within 0 yds": "all nearby enemies",
    "convert 0 Mana into 0 Energy": "convert Mana into Energy",
    "restore 0.0% of": "restore part of",
}


def number(formula) -> float:
    if isinstance(formula, int | float):
        return formula
    if "fx" in formula:
        return number(formula["fx"]["b"])
    if "o" in formula:
        return OPERATIONS[formula["o"]](*[number(value) for value in formula["a"]])
    return READER.get(formula.get("v"), 0)


def text(parts: str | list | None) -> str:
    if parts is None or isinstance(parts, str):
        return parts or ""
    words = []
    for part in parts:
        if isinstance(part, str):
            words.append(part)
        elif "if" in part:
            words.append(text(part["y"] if number(part["if"]) else part["n"]))
        else:
            value = number(part["n"])
            written = f"{abs(value) if part.get('abs') else value:.{part['p']}f}"
            words.append(
                written.rstrip("0").rstrip(".") if part.get("t") and part["p"] else written
            )
    written = "".join(words).strip()
    for wrong, right in MISSING_NUMBERS.items():
        written = written.replace(wrong, right)
    return written


def slot(item: dict) -> str:
    """ "Leather Chest", "Sword" or "Neck"."""
    if weapon := item.get("weaponType"):
        return WEAPON_NAMES[weapon]
    return f"{ARMOR[item.get('armorType', 0)]} {SLOTS[item['type']]}".strip()


def boss_loot(database: dict, levels: dict[int, int]) -> dict:
    npcs = {npc["id"]: npc["name"] for npc in database["npcs"]}
    loot: dict = {}
    for item in database["items"]:
        for source in item.get("sources", []):
            drop = source.get("drop", {})
            if drop.get("zoneId") not in RAID_ZONES or drop.get("otherName") == "Trash":
                continue
            name = npcs.get(drop.get("npcId")) or drop["otherName"]
            boss = loot.setdefault(BOSS_OF.get(name, name), {"items": {}, "tier": []})
            if item["id"] in TIER_SETS:
                # What drops is a token, and each class changes it for its own piece
                if SLOTS[item["type"]] not in boss["tier"]:
                    boss["tier"].append(SLOTS[item["type"]])
                continue
            boss["items"][item["id"]] = {
                "id": item["id"],
                "name": item["name"],
                "quality": item["quality"],
                "level": levels.get(item["id"]),
                "slot": slot(item),
                "icon": item.get("icon"),
            }
    return {
        boss: {"items": list(found["items"].values()), "tier": found["tier"]}
        for boss, found in sorted(loot.items())
    }


def main(source: Path) -> None:
    levels, icons = {}, {}
    for name in ("leftover_db.json", "db.json"):  # the second one is reviewed, so it wins
        database = read(source / "assets/database" / name)
        for item in database["items"]:
            level = item.get("scalingOptions", {}).get("0", {}).get("ilvl")
            if level:
                levels[item["id"]] = level
        icons |= {spell["id"]: spell["icon"] for spell in database["spellIcons"]}
    write(ITEM_LEVELS, dict(sorted(levels.items())))

    write(LOOT, boss_loot(read(source / "assets/database/db.json"), levels))

    spells = read(source / "assets/database/tooltips.json")["spells"]
    talents = {}
    for wow_class in CLASSES:
        trees = read(source / f"ui/sim/talents/trees/{wow_class}.json")
        talents[wow_class] = [
            {
                "name": tree["name"],
                "talents": [
                    {
                        "id": talent["definitionId"],  # the same ID as in Blizzard's API
                        "name": talent["fancyName"],
                        "row": talent["location"]["rowIdx"],
                        "column": talent["location"]["colIdx"],
                        "max": talent["maxPoints"],
                        "icon": icons.get(talent["spellId"]),
                        # The talent it depends on
                        "needs": [needs["rowIdx"], needs["colIdx"]]
                        if (needs := talent.get("prereqLocation"))
                        else None,
                        # Cost and range, cast time and cooldown. Passive ones have nothing
                        "header": [[text(side) for side in line] for line in spell.get("h", [])],
                        # What it does at each rank
                        "texts": [text(rank) for rank in spell.get("x") or [spell["d"]]],
                    }
                    for talent in tree["talents"]
                    for spell in [spells[str(talent["spellId"])]]
                ],
            }
            for tree in trees
        ]
    write(TALENTS, talents)
    print(f"{len(levels)} items and {len(talents)} classes")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
