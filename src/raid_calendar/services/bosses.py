"""What a boss drops, how it went with the group and who got its loot."""

import json
import logging
from collections import defaultdict
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, selectinload

from raid_calendar.core.instances import Instance
from raid_calendar.models import GameItem, Raid
from raid_calendar.schemas.raid import BossAward, BossItem, BossRaid, BossRead
from raid_calendar.services import blizzard
from raid_calendar.services.progress import COUNTS

logger = logging.getLogger("uvicorn.error")

ICON_URL = "https://render.worldofwarcraft.com/forever-eu/icons/56/{}.jpg"
# Boss -> its items and the slots of its tier tokens. See scripts/update_game_data.py
LOOT: dict[str, dict] = json.loads(
    (Path(__file__).parent.parent / "data" / "boss_loot.json").read_text()
)


def read_boss(db: Session, instance: Instance, boss: str) -> BossRead:
    raids = db.execute(
        select(Raid, COUNTS)
        .where(Raid.instance == instance)
        .order_by(Raid.starts_at.desc())
        .options(selectinload(Raid.kills), selectinload(Raid.boss_logs), selectinload(Raid.loot))
    ).all()
    history = []
    awards: dict[int, list[BossAward]] = defaultdict(list)
    for raid, counts in raids:
        is_dead = any(kill.boss == boss for kill in raid.kills)
        log = next((log for log in raid.boss_logs if log.boss == boss), None)
        if counts and (is_dead or log):
            history.append(
                BossRaid(
                    raid_id=raid.id,
                    starts_at=raid.starts_at,
                    is_dead=is_dead,
                    wipes=log.wipes if log else None,
                    kill_seconds=log.kill_seconds if log else None,
                    best_percent=log.best_percent if log else None,
                )
            )
        for award in raid.loot:
            awards[award.item_id].append(
                BossAward(awarded_to=award.awarded_to, raid_id=raid.id, starts_at=raid.starts_at)
            )

    loot = LOOT.get(boss, {"items": [], "tier": []})
    icons = find_icons(db, [item["id"] for item in loot["items"] if not item["icon"]])
    return BossRead(
        raids=history,
        loot=[
            BossItem(
                **item
                | {
                    "icon": ICON_URL.format(item["icon"])
                    if item["icon"]
                    else icons.get(item["id"]),
                    "awards": awards[item["id"]],
                }
            )
            for item in loot["items"]
        ],
        tier=loot["tier"],
    )


def find_icons(db: Session, ids: list[int]) -> dict[int, str | None]:
    """The icons that our list doesn't have. Blizzard is asked only once for each."""
    known = {
        item.id: item.icon for item in db.scalars(select(GameItem).where(GameItem.id.in_(ids)))
    }
    missing = [item_id for item_id in ids if item_id not in known]
    if not missing or not blizzard.is_configured():
        return known
    found = blizzard.fetch_items(missing)
    if found:
        rows = [{"id": i, "icon": icon, "level": level} for i, (icon, level) in found.items()]
        db.execute(insert(GameItem).values(rows).on_conflict_do_nothing())
        db.commit()
    return known | {item_id: icon for item_id, (icon, _) in found.items()}
