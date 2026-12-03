"""Public & Admin Event Settings endpoints (dynamic fees and event metadata)."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import User
from app.schemas import EventSettingsOut, EventSettingsUpdate, settings_to_out
from app.seed import get_or_create_event_settings

router = APIRouter(tags=["Settings"])


@router.get("/api/public/settings", response_model=EventSettingsOut)
def public_get_settings(db: Session = Depends(get_db)) -> EventSettingsOut:
    """Return dynamic registration fees and event details for public forms."""
    event_settings = get_or_create_event_settings(db)
    return settings_to_out(event_settings)


@router.get("/api/settings", response_model=EventSettingsOut)
def admin_get_settings(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> EventSettingsOut:
    """Return dynamic registration fees and event details for admin settings."""
    event_settings = get_or_create_event_settings(db)
    return settings_to_out(event_settings)


@router.put("/api/settings", response_model=EventSettingsOut)
def admin_update_settings(
    payload: EventSettingsUpdate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> EventSettingsOut:
    """Update dynamic registration fees and event details for current/future events."""
    event_settings = get_or_create_event_settings(db)
    data = payload.model_dump(exclude_unset=True)
    for field_name, value in data.items():
        setattr(event_settings, field_name, value)
    db.commit()
    db.refresh(event_settings)
    return settings_to_out(event_settings)
