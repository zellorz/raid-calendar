"""Keep our own copy of the character pictures.

Blizzard always uses the same address for a character and replaces the picture behind it. With a
copy, past raids can keep the look of that day. Each picture is stored once: its ID is the hash
of its content, so the same look in ten raids takes the space of one.
"""

import logging
from hashlib import sha256
from io import BytesIO

import httpx
from PIL import Image
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from raid_calendar.models import Picture

logger = logging.getLogger("uvicorn.error")

HOST = "https://render.worldofwarcraft.com/"  # the server never downloads from anywhere else
MAX_BYTES = 8_000_000
MAX_PIXELS = 4_000_000
VISIBLE = 24  # out of 255. Fainter pixels are only the soft edge


def save_picture(db: Session, url: str | None) -> str | None:
    """Download a picture and store it. Returns its ID, or None if something goes wrong."""
    if url is None or not url.startswith(HOST):
        return None
    try:
        with httpx.Client(timeout=20) as client:
            content = client.get(url).raise_for_status().content
        if len(content) > MAX_BYTES:
            raise ValueError("The picture is too big")
        picture = cut_out(content)
    except (httpx.HTTPError, OSError, ValueError, Image.DecompressionBombError) as error:
        logger.warning("Could not save a picture: %r", error)
        return None
    db.execute(insert(Picture).values(picture).on_conflict_do_nothing())
    return picture["id"]


def cut_out(content: bytes) -> dict:
    """Remove the empty space around the character, remembering where the middle was.

    The size is not changed: Blizzard draws everyone at the same distance, so in a group picture
    a tauren is still taller than a gnome.
    """
    with Image.open(BytesIO(content)) as original:
        if original.width * original.height > MAX_PIXELS:
            raise ValueError("The picture is too big")
        image = original.convert("RGBA")
    box = image.getchannel("A").point(lambda alpha: 255 if alpha > VISIBLE else 0).getbbox()
    if box is None:
        raise ValueError("The picture is empty")
    left, _, right, _ = box
    # The character stands in the middle. A long weapon would move the middle of the cut out part
    center = (image.width / 2 - left) / (right - left)
    result = BytesIO()
    image.crop(box).save(result, "WEBP", quality=82, method=4)
    data = result.getvalue()
    return {
        "id": sha256(data).hexdigest(),
        "data": data,
        "width": box[2] - box[0],
        "height": box[3] - box[1],
        "center": round(min(1, max(0, center)), 3),
    }
