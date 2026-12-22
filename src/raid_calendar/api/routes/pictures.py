from fastapi import APIRouter, HTTPException, Response, status

from raid_calendar.api.deps import DbSession
from raid_calendar.models import Picture

router = APIRouter(tags=["pictures"])


@router.get("/pictures/{picture_id}", response_class=Response)
def read_picture(picture_id: str, db: DbSession) -> Response:
    """A character picture. Without the invite key: an <img> cannot send it, the ID cannot be
    guessed, and Blizzard shows the same picture to everyone."""
    picture = db.get(Picture, picture_id)
    if picture is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    # The ID changes with the content, so browsers can keep it forever
    headers = {"Cache-Control": "public, max-age=31536000, immutable"}
    return Response(picture.data, media_type="image/webp", headers=headers)
