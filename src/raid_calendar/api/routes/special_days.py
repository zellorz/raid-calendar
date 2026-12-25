"""Days with something to say about them. Only the admin writes them."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Body, Depends, HTTPException, status
from sqlalchemy.orm import Session

from raid_calendar.api.deps import DbSession, require_admin
from raid_calendar.models import SpecialDay
from raid_calendar.schemas.special_day import SpecialDayRead, SpecialDayWrite
from raid_calendar.services.pictures import save_upload

router = APIRouter(
    prefix="/special-days", tags=["special days"], dependencies=[Depends(require_admin)]
)


def get_special_day(db: Session, day: date) -> SpecialDay:
    found = db.get(SpecialDay, day)
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Special day not found")
    return found


@router.put("/{day}")
def write_special_day(day: date, data: SpecialDayWrite, db: DbSession) -> SpecialDayRead:
    found = db.get(SpecialDay, day)
    if found is None:
        found = SpecialDay(day=day)
        db.add(found)
    found.title, found.message, found.color = data.title, data.message, data.color
    if not data.keep_picture:
        found.picture_id = None
    db.commit()
    return SpecialDayRead.model_validate(found)


@router.put("/{day}/picture")
def write_picture(
    day: date, content: Annotated[bytes, Body(media_type="image/webp")], db: DbSession
) -> SpecialDayRead:
    """The picture as it is, without a form around it. The browser has already cropped it."""
    found = get_special_day(db, day)
    try:
        found.picture_id = save_upload(db, content)
    except ValueError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)) from error
    db.commit()
    return SpecialDayRead.model_validate(found)


@router.delete("/{day}", status_code=status.HTTP_204_NO_CONTENT)
def delete_special_day(day: date, db: DbSession) -> None:
    db.delete(get_special_day(db, day))
    db.commit()
