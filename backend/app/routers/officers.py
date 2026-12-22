"""Admin-only Officer account management endpoints."""

import threading

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status as http_status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import hash_password, require_admin
from app.database import get_db
from app.models import User, utcnow
from app.schemas import (
    OfficerCreate,
    OfficerOut,
    OfficerPasswordReset,
    OfficerUpdate,
    officer_to_out,
)

router = APIRouter(
    prefix="/api/officers",
    tags=["Officers"],
    dependencies=[Depends(require_admin)],
)

# Serialize admin-privilege/status/deletion mutations in-process so concurrent
# requests cannot simultaneously demote, deactivate, or delete the last admins.
_officer_mutation_lock = threading.Lock()


def _lock_and_refresh_admin_state(db: Session, current_admin_id: int) -> User:
    """Refresh session snapshot (and row-lock active admins on PostgreSQL) inside lock."""
    db.rollback()
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        db.scalars(
            select(User.id)
            .where(User.is_admin.is_(True), User.is_active.is_(True))
            .order_by(User.id.asc())
            .with_for_update()
        ).all()
    fresh_admin = db.get(User, current_admin_id)
    if fresh_admin is None or not fresh_admin.is_active:
        raise HTTPException(
            status_code=http_status.HTTP_401_UNAUTHORIZED,
            detail="User account is inactive.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not fresh_admin.is_admin:
        raise HTTPException(
            status_code=http_status.HTTP_403_FORBIDDEN,
            detail="Administrator privileges required.",
        )
    return fresh_admin


def _get_officer_or_404(db: Session, officer_id: int) -> User:
    officer = db.get(User, officer_id)
    if officer is None:
        raise HTTPException(
            status_code=http_status.HTTP_404_NOT_FOUND,
            detail="Officer account not found.",
        )
    return officer


def _count_other_active_admins(db: Session, exclude_user_id: int) -> int:
    count = db.scalar(
        select(func.count(User.id)).where(
            User.id != exclude_user_id,
            User.is_admin.is_(True),
            User.is_active.is_(True),
        )
    )
    return int(count or 0)


@router.get("", response_model=list[OfficerOut])
def list_officers(
    search: str | None = Query(default=None),
    status: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[OfficerOut]:
    """List officer accounts with optional search and active/inactive filter."""
    stmt = select(User)

    if search and search.strip():
        term = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(User.name).like(term),
                func.lower(User.email).like(term),
                func.lower(func.coalesce(User.role_label, "")).like(term),
            )
        )

    if status and status.strip():
        status_norm = status.strip().lower()
        if status_norm == "active":
            stmt = stmt.where(User.is_active.is_(True))
        elif status_norm == "inactive":
            stmt = stmt.where(User.is_active.is_(False))

    stmt = stmt.order_by(User.is_admin.desc(), func.lower(User.name).asc(), User.id.asc())
    officers = db.scalars(stmt).all()
    return [officer_to_out(officer) for officer in officers]


@router.post("", response_model=OfficerOut, status_code=http_status.HTTP_201_CREATED)
def create_officer(
    payload: OfficerCreate,
    db: Session = Depends(get_db),
) -> OfficerOut:
    """Create a new officer or administrator account."""
    existing = db.scalar(select(User.id).where(func.lower(User.email) == payload.email))
    if existing is not None:
        raise HTTPException(
            status_code=http_status.HTTP_409_CONFLICT,
            detail="An officer account with this username already exists.",
        )

    officer = User(
        name=payload.name,
        email=payload.email,
        password_hash=hash_password(payload.password),
        role_label=payload.role_label,
        is_admin=payload.is_admin,
        is_active=payload.is_active,
        can_view_finance=True if payload.is_admin else bool(payload.can_view_finance),
        can_toggle_food=True if payload.is_admin else bool(payload.can_toggle_food),
        has_completed_tutorial=False,
    )
    db.add(officer)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=http_status.HTTP_409_CONFLICT,
            detail="An officer account with this username already exists.",
        ) from exc
    db.refresh(officer)
    return officer_to_out(officer)


@router.put("/{officer_id}", response_model=OfficerOut)
def update_officer(
    officer_id: int,
    payload: OfficerUpdate,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
) -> OfficerOut:
    """Update officer profile, role label, admin flag, or active status."""
    current_admin_id = current_admin.id
    fields_set = payload.model_fields_set

    with _officer_mutation_lock:
        _lock_and_refresh_admin_state(db, current_admin_id)
        officer = _get_officer_or_404(db, officer_id)

        if "email" in fields_set and payload.email is not None:
            duplicate = db.scalar(
                select(User.id).where(
                    func.lower(User.email) == payload.email,
                    User.id != officer.id,
                )
            )
            if duplicate is not None:
                raise HTTPException(
                    status_code=http_status.HTTP_409_CONFLICT,
                    detail="An officer account with this username already exists.",
                )

        next_is_admin = payload.is_admin if "is_admin" in fields_set else officer.is_admin
        next_is_active = payload.is_active if "is_active" in fields_set else officer.is_active

        if officer.id == current_admin_id and next_is_admin is False:
            raise HTTPException(
                status_code=http_status.HTTP_400_BAD_REQUEST,
                detail="You cannot remove your own administrator privileges.",
            )
        if officer.id == current_admin_id and next_is_active is False:
            raise HTTPException(
                status_code=http_status.HTTP_400_BAD_REQUEST,
                detail="You cannot deactivate your own account.",
            )
        if officer.is_admin and officer.is_active and (not next_is_admin or not next_is_active):
            if _count_other_active_admins(db, officer.id) == 0:
                raise HTTPException(
                    status_code=http_status.HTTP_400_BAD_REQUEST,
                    detail="Cannot demote or deactivate the last active administrator.",
                )

        if "name" in fields_set and payload.name is not None:
            officer.name = payload.name
        if "email" in fields_set and payload.email is not None:
            officer.email = payload.email
        if "role_label" in fields_set:
            officer.role_label = payload.role_label
        if "is_admin" in fields_set and payload.is_admin is not None:
            officer.is_admin = payload.is_admin
        if "is_active" in fields_set and payload.is_active is not None:
            officer.is_active = payload.is_active
        if "can_view_finance" in fields_set and payload.can_view_finance is not None:
            officer.can_view_finance = bool(payload.can_view_finance)
        if "can_toggle_food" in fields_set and payload.can_toggle_food is not None:
            officer.can_toggle_food = bool(payload.can_toggle_food)
        if officer.is_admin:
            officer.can_view_finance = True
            officer.can_toggle_food = True

        officer.updated_at = utcnow()
        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise HTTPException(
                status_code=http_status.HTTP_409_CONFLICT,
                detail="An officer account with this username already exists.",
            ) from exc
        db.refresh(officer)
        return officer_to_out(officer)


@router.post("/{officer_id}/reset-password", response_model=OfficerOut)
def reset_officer_password(
    officer_id: int,
    payload: OfficerPasswordReset,
    db: Session = Depends(get_db),
) -> OfficerOut:
    """Reset an officer account password."""
    officer = _get_officer_or_404(db, officer_id)
    officer.password_hash = hash_password(payload.password)
    officer.updated_at = utcnow()
    db.commit()
    db.refresh(officer)
    return officer_to_out(officer)


@router.delete("/{officer_id}", status_code=http_status.HTTP_204_NO_CONTENT)
def delete_officer(
    officer_id: int,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
) -> Response:
    """Delete an officer account (blocked for self-deletion and last active admin)."""
    current_admin_id = current_admin.id

    with _officer_mutation_lock:
        _lock_and_refresh_admin_state(db, current_admin_id)
        officer = _get_officer_or_404(db, officer_id)

        if officer.id == current_admin_id:
            raise HTTPException(
                status_code=http_status.HTTP_400_BAD_REQUEST,
                detail="You cannot delete your own account.",
            )

        if officer.is_admin and officer.is_active:
            if _count_other_active_admins(db, officer.id) == 0:
                raise HTTPException(
                    status_code=http_status.HTTP_400_BAD_REQUEST,
                    detail="Cannot delete the last active administrator.",
                )

        db.delete(officer)
        db.commit()
        return Response(status_code=http_status.HTTP_204_NO_CONTENT)
