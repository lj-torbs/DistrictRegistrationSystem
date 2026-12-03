"""Shared domain validation helpers for organization hierarchy and duplicate detection."""

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Church, Circuit, Delegate, Zone


def format_delegate_full_name(first_name: str, last_name: str, suffix: str = "") -> str:
    """Format full name cleanly for error messages."""
    parts = [first_name.strip(), last_name.strip()]
    if suffix and suffix.strip():
        parts.append(suffix.strip())
    return " ".join(p for p in parts if p)


def validate_org_hierarchy(
    db: Session,
    zone_id: int,
    circuit_id: int,
    church_id: int,
) -> tuple[Zone, Circuit, Church]:
    """Validate that zone, circuit, and church exist and belong together hierarchically."""
    zone = db.get(Zone, zone_id)
    if zone is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Zone with id {zone_id} not found.",
        )

    circuit = db.get(Circuit, circuit_id)
    if circuit is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Circuit with id {circuit_id} not found.",
        )
    if circuit.zone_id != zone.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Circuit '{circuit.circuit_name}' does not belong to Zone '{zone.zone_name}'.",
        )

    church = db.get(Church, church_id)
    if church is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Church with id {church_id} not found.",
        )
    if church.circuit_id != circuit.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Church '{church.church_name}' does not belong to Circuit '{circuit.circuit_name}'.",
        )

    return zone, circuit, church


def assert_unique_delegate(
    db: Session,
    *,
    last_name: str,
    first_name: str,
    suffix: str,
    church_id: int,
    exclude_delegate_id: int | None = None,
) -> None:
    """Enforce unique (last_name, first_name, suffix, church_id) case-insensitively."""
    norm_last = last_name.strip().lower()
    norm_first = first_name.strip().lower()
    norm_suffix = (suffix or "").strip().lower()

    stmt = select(Delegate.id).where(
        func.lower(func.trim(Delegate.last_name)) == norm_last,
        func.lower(func.trim(Delegate.first_name)) == norm_first,
        func.lower(func.trim(Delegate.suffix)) == norm_suffix,
        Delegate.church_id == church_id,
    )
    if exclude_delegate_id is not None:
        stmt = stmt.where(Delegate.id != exclude_delegate_id)

    existing_id = db.scalar(stmt)
    if existing_id is not None:
        full_name = format_delegate_full_name(first_name, last_name, suffix)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Duplicate delegate: {full_name} is already registered in this church.",
        )


def parse_bool_flag(value: object, default: bool = False) -> bool:
    """Parse boolean values from form fields, query strings, or CSV cells."""
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    text = str(value).strip().lower()
    if text in {"1", "true", "yes", "y", "on"}:
        return True
    if text in {"0", "false", "no", "n", "off", ""}:
        return False
    return default
