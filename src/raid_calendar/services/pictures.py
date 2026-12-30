"""Keep our own copy of the character pictures.

Blizzard always uses the same address for a character and replaces the picture behind it. With a
copy, past raids can keep the look of that day. Each picture is stored once: its ID is the hash
of its content, so the same look in ten raids takes the space of one.
"""

import logging
from collections.abc import Callable
from hashlib import sha256
from io import BytesIO

import httpx
from PIL import Image, ImageOps
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from raid_calendar.models import Picture

logger = logging.getLogger("uvicorn.error")

HOST = "https://render.worldofwarcraft.com/"  # the server never downloads from anywhere else
MAX_BYTES = 8_000_000
MAX_PIXELS = 4_000_000
SPECIAL_DAY_SIZE = (600, 1250)  # the column of a day in the calendar, twice as big
EMBLEM_SIZE = (256, 256)
VISIBLE = 24  # out of 255. Fainter pixels are only the soft edge

# Middle and side of the square with the head, in Blizzard's pictures of 1600 pixels. Everyone of
# the same race and gender stands in the same pose, so clothes and weapons don't matter.
# Measured on 29 real characters. Not seen yet: female trolls and taurens, and the Alliance
HEADS: dict[tuple[str, str], tuple[int, int, int]] = {
    ("Orc", "MALE"): (758, 464, 134),
    ("Orc", "FEMALE"): (805, 452, 112),
    ("Tauren", "MALE"): (748, 462, 176),
    ("Troll", "MALE"): (781, 446, 140),
    ("Undead", "MALE"): (744, 464, 116),
    ("Undead", "FEMALE"): (776, 466, 112),
}
ANY_HEAD = (770, 455, 170)  # wider, to not miss it
HEADS_WIDTH = 1600


def save_picture(db: Session, url: str | None) -> str | None:
    """Download a picture and store it. Returns its ID, or None if something goes wrong."""
    return save_pictures(db, url, cut_out)[0]


def save_character(
    db: Session, url: str | None, race: str, gender: str
) -> tuple[str | None, str | None]:
    """Store two pictures from the same one: the whole body and only the head."""
    body, head = save_pictures(db, url, cut_out, lambda content: cut_head(content, race, gender))
    return body, head


def save_pictures(db: Session, url: str | None, *cuts: Callable[[bytes], dict]) -> list[str | None]:
    """Download a picture once and store every cut of it."""
    nothing: list[str | None] = [None] * len(cuts)
    if url is None or not url.startswith(HOST):
        return nothing
    try:
        with httpx.Client(timeout=20) as client:
            content = client.get(url).raise_for_status().content
        if len(content) > MAX_BYTES:
            raise ValueError("The picture is too big")
        pictures = [cut(content) for cut in cuts]
    except (httpx.HTTPError, OSError, ValueError, Image.DecompressionBombError) as error:
        logger.warning("Could not save a picture: %r", error)
        return nothing
    for picture in pictures:
        db.execute(insert(Picture).values(picture).on_conflict_do_nothing())
    return [picture["id"] for picture in pictures]


def save_upload(db: Session, content: bytes) -> str:
    """Store a picture sent by someone. It is drawn again here, so whatever came inside the file
    besides the picture is gone."""
    if len(content) > MAX_BYTES:
        raise ValueError("The picture is too big")
    try:
        image = read_image(content)
    except (OSError, Image.DecompressionBombError) as error:
        raise ValueError("That is not a picture") from error
    picture = to_picture(ImageOps.fit(image, SPECIAL_DAY_SIZE), center=0.5)
    db.execute(insert(Picture).values(picture).on_conflict_do_nothing())
    return picture["id"]


def cut_out(content: bytes) -> dict:
    """Remove the empty space around the character, remembering where the middle was.

    The size is not changed: Blizzard draws everyone at the same distance, so in a group picture
    a tauren is still taller than a gnome.
    """
    image = read_image(content)
    box = image.getchannel("A").point(lambda alpha: 255 if alpha > VISIBLE else 0).getbbox()
    if box is None:
        raise ValueError("The picture is empty")
    left, _, right, _ = box
    # The character stands in the middle. A long weapon would move the middle of the cut out part
    center = (image.width / 2 - left) / (right - left)
    return to_picture(image.crop(box), center=round(min(1, max(0, center)), 3))


def cut_head(content: bytes, race: str, gender: str) -> dict:
    """Our own close-up, without background. Blizzard's has a red one and a tiny head."""
    image = read_image(content)
    scale = image.width / HEADS_WIDTH
    x, y, side = HEADS.get((race, gender), ANY_HEAD)
    left, top = round((x - side / 2) * scale), round((y - side / 2) * scale)
    size = round(side * scale)
    return to_picture(image.crop((left, top, left + size, top + size)), center=0.5)


def cut_emblem(content: bytes, color: str) -> dict:
    """The drawing of a guild, painted with its color. It comes in gray, and what is not drawing can
    be either transparent or black."""
    image = read_image(content)
    light, mask = image.convert("L"), image.getchannel("A")
    if mask.getextrema()[0] == 255:
        mask = light
    box = mask.point(lambda alpha: 255 if alpha > VISIBLE else 0).getbbox()
    if box is None:
        raise ValueError("The picture is empty")
    brightest = Image.composite(light, Image.new("L", image.size), mask).getextrema()[1]
    if brightest > 60:  # keep its shadows. A drawing that is all black has none
        light = light.point(lambda value: min(255, round(value * 255 / brightest)))
    else:
        light = Image.new("L", image.size, 255)
    painted = ImageOps.colorize(light, "black", color).convert("RGBA")
    painted.putalpha(mask)
    painted = painted.crop(box)
    painted.thumbnail(EMBLEM_SIZE)
    return to_picture(painted, center=0.5)


def save_emblem(db: Session, url: str | None, color: str) -> str | None:
    return save_pictures(db, url, lambda content: cut_emblem(content, color))[0]


def read_image(content: bytes) -> Image.Image:
    with Image.open(BytesIO(content)) as original:
        if original.width * original.height > MAX_PIXELS:
            raise ValueError("The picture is too big")
        return original.convert("RGBA")


def to_picture(image: Image.Image, center: float) -> dict:
    result = BytesIO()
    image.save(result, "WEBP", quality=82, method=4)
    data = result.getvalue()
    return {
        "id": sha256(data).hexdigest(),
        "data": data,
        "width": image.width,
        "height": image.height,
        "center": center,
    }
