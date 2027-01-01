"""What the website shows of the loot of a raid."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from raid_calendar.models import GameItem
from raid_calendar.schemas.raid import ItemRead
from raid_calendar.services import blizzard
from raid_calendar.services.bosses import ICON_URL, LOOT, find_icons

RETRY_AFTER = timedelta(minutes=30)

# The loot of the bosses, which is already in our lists
KNOWN = {item["id"]: item for boss in LOOT.values() for item in boss["items"]}

_failed: dict[int, datetime] = {}


def read_items(db: Session, ids: set[int]) -> list[ItemRead]:
    """From our lists or, if they don't have it, from Blizzard. The ones that nobody knows are left
    out."""
    ours = [KNOWN[item_id] for item_id in sorted(ids & KNOWN.keys())]
    icons = find_icons(db, [item["id"] for item in ours if not item["icon"]])
    found = [
        ItemRead(
            **item
            | {"icon": ICON_URL.format(item["icon"]) if item["icon"] else icons.get(item["id"])}
        )
        for item in ours
    ]
    others = find_details(db, sorted(ids - KNOWN.keys()))
    return found + [ItemRead(id=item_id, **details) for item_id, details in others.items()]


def find_details(db: Session, ids: list[int]) -> dict[int, dict]:
    """Blizzard is asked only once for each."""
    rows = db.scalars(select(GameItem).where(GameItem.id.in_(ids), GameItem.details.is_not(None)))
    known = {row.id: row.details for row in rows if row.details}
    now = datetime.now(UTC)
    missing = [
        item_id
        for item_id in ids
        if item_id not in known and now - _failed.get(item_id, now - RETRY_AFTER * 2) > RETRY_AFTER
    ]
    if not missing or not blizzard.is_configured():
        return known
    new = blizzard.fetch_item_details(missing)
    _failed.update(dict.fromkeys(set(missing) - new.keys(), now))
    if new:
        query = insert(GameItem).values(
            [
                {"id": i, "icon": item["icon"], "level": item["level"], "details": item}
                for i, item in new.items()
            ]
        )
        changes = {"details": query.excluded.details}
        db.execute(query.on_conflict_do_update(index_elements=["id"], set_=changes))
        db.commit()
    return known | new
