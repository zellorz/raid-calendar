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
HANDS = ["", "Main Hand", "One-Hand", "Off Hand", "Two-Hand"]
WEAPONS = " Axe Dagger Fist_Weapon Mace Held Polearm Shield Staff Sword".split(" ")
RANGED = " Bow Crossbow Gun Thrown Wand Idol Libram Totem Sigil".split(" ")
CREATURES = " Beasts Demons Dragonkin Elementals Giants Humanoids Mechanicals Undead".split(" ")

# Number of each stat in wowsims -> how the game writes it
WHITE_STATS = {0: "Strength", 1: "Agility", 2: "Stamina", 3: "Intellect"}
GREEN_STATS = {
    13: "Spirit",
    28: "Bonus Armor",
    32: "Arcane Resistance",
    33: "Fire Resistance",
    34: "Frost Resistance",
    35: "Nature Resistance",
    36: "Shadow Resistance",
    22: "Defense",
    14: "Attack Power",
    16: "Feral Attack Power",
    6: "Arcane Damage",
    7: "Fire Damage",
    8: "Frost Damage",
    9: "Holy Damage",
    10: "Nature Damage",
    11: "Shadow Damage",
    12: "Spell Piercing",
    20: "Armor Penetration",
    29: "Health",
    30: "Mana",
    31: "Mana per 5 sec.",
}
# Points that make a 1% at level 60
PERCENT_STATS = {
    17: ("Hit", 10),
    18: ("Critical Strike", 14),
    19: ("Haste", 10),
    21: ("Expertise", 10),
    25: ("Dodge", 12),
    26: ("Parry", 15),
    23: ("Block", 5),
}
SHIELD = 7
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


def slot_and_kind(item: dict) -> tuple[str, str]:
    """("Chest", "Cloth"), ("Two-Hand", "Sword") or ("Neck", "")."""
    if weapon := item.get("weaponType"):
        return HANDS[item.get("handType", 0)], WEAPONS[weapon].replace("_", " ")
    slot = SLOTS[item.get("type", 0)]
    if slot == "Ranged":
        return slot, RANGED[item.get("rangedWeaponType", 0)]
    return slot, ARMOR[item.get("armorType", 0)] if slot != "Back" else ""


def group(item: dict) -> str:
    """Where to look for it in a long list."""
    if item.get("weaponType") or item.get("type") == SLOTS.index("Ranged"):
        return "Weapons"
    return slot_and_kind(item)[1] or "Other"


def item_text(item: dict, tooltip: dict, spells: dict) -> dict[str, list[str]]:
    """What the game writes about an item, separated by color: white, green and its effects."""
    numbers = item["scalingOptions"]["0"]
    # What an effect already says is also in the stats: it goes only once
    said = tooltip.get("w") or {}
    stats = {
        int(stat): value - said.get(stat, 0) for stat, value in numbers.get("stats", {}).items()
    }
    white, green = [], []
    if armor := stats.get(27):
        white.append(f"{armor:g} Armor")
    if item.get("weaponType") == SHIELD and stats.get(24):
        white.append(f"{stats.pop(24):g} Block")
    if low := numbers.get("weaponDamageMin"):
        high, speed = numbers["weaponDamageMax"], item["weaponSpeed"]
        white.append(f"{low:.0f} - {high:.0f} Damage, Speed {speed:.2f}")
        white.append(f"({(low + high) / 2 / speed:.1f} damage per second)")
    white += [f"+{stats[stat]:g} {name}" for stat, name in WHITE_STATS.items() if stats.get(stat)]

    for stat, (name, points) in PERCENT_STATS.items():
        if stats.get(stat):
            green.append(f"{round(stats[stat] / points, 1):+g}% {name}")
    healing, damage = stats.get(4, 0), stats.get(5, 0)
    if healing and healing == damage:
        green.append(f"+{damage:g} Spell Power")
    else:
        green += [f"+{healing:g} Healing"] if healing else []
        green += [f"+{damage:g} Spell Damage"] if damage else []
    green += [f"{stats[stat]:+g} {name}" for stat, name in GREEN_STATS.items() if stats.get(stat)]
    # Attack power counts for both, so the ranged one only matters when there is more
    if (ranged := stats.get(15, 0) - stats.get(14, 0)) > 0:
        green.append(f"+{ranged:g} Ranged Attack Power")
    if stats.get(24):
        green.append(f"+{stats[24]:g} Block Value")
    for bonus in numbers.get("mobTypeStats", []):
        against = " and ".join(CREATURES[creature] for creature in bonus["mobTypes"])
        extra = dict(enumerate(bonus["unitStats"].get("stats", [])))
        green += [
            f"+{extra[stat]:g} {name} against {against}"
            for stat, name in [(14, "Attack Power"), (5, "Spell Damage")]
            if extra.get(stat)
        ]

    effects = []
    for trigger, spell_id, cooldown, *_ in tooltip.get("e", []):
        spell = spells.get(str(spell_id), {})
        if written := text(spell.get("d")):
            when = {0: "Use", 1: "Equip", 2: "Chance on hit"}.get(trigger, "Use")
            wait = f" ({cooldown_text(cooldown)} Cooldown)" if cooldown else ""
            effects.append(f"{when}: {written}{wait}")
    return {"stats": white, "bonuses": green, "effects": effects}


def cooldown_text(milliseconds: int) -> str:
    seconds = milliseconds / 1000
    if seconds >= 3600:
        return f"{seconds / 3600:g} Hour"
    return f"{seconds / 60:g} Min" if seconds >= 60 else f"{seconds:g} Sec"


def boss_loot(database: dict, tooltips: dict, levels: dict[int, int]) -> dict:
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
                "slot": slot_and_kind(item)[0],
                "kind": slot_and_kind(item)[1],
                "group": group(item),
                "icon": item.get("icon"),
                **item_text(item, tooltips["items"].get(str(item["id"]), {}), tooltips["spells"]),
            }
    return {
        boss: {
            "items": sorted(
                found["items"].values(),
                key=lambda item: SLOTS.index(item["slot"]) if item["slot"] in SLOTS else 99,
            ),
            "tier": found["tier"],
        }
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

    tooltips = read(source / "assets/database/tooltips.json")
    write(LOOT, boss_loot(read(source / "assets/database/db.json"), tooltips, levels))

    spells = tooltips["spells"]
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
