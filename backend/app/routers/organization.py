"""Public lookup and admin CRUD endpoints for Zones, Circuits, and Churches."""

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.auth import get_current_user
from app.database import get_db
from app.models import Church, Circuit, Delegate, User, Zone, utcnow
from app.schemas import (
    ChurchContributionUpdate,
    ChurchCreate,
    ChurchOut,
    ChurchUpdate,
    CircuitCreate,
    CircuitOut,
    CircuitUpdate,
    PublicChurchOut,
    PublicCircuitOut,
    PublicZoneOut,
    ZoneCreate,
    ZoneOut,
    ZoneUpdate,
    normalize_optional_str,
)
from app.seed import get_or_create_event_settings

router = APIRouter(tags=["Organization"])


# ---------------------------------------------------------------------------
# Helpers to build enriched ZoneOut / CircuitOut / ChurchOut
# ---------------------------------------------------------------------------


def _zone_to_out(db: Session, zone: Zone) -> ZoneOut:
    circuits_count = db.scalar(select(func.count(Circuit.id)).where(Circuit.zone_id == zone.id)) or 0
    delegates_count = db.scalar(select(func.count(Delegate.id)).where(Delegate.zone_id == zone.id)) or 0
    return ZoneOut(
        id=zone.id,
        zone_name=zone.zone_name,
        circuits_count=circuits_count,
        delegates_count=delegates_count,
    )


def _circuit_to_out(db: Session, circuit: Circuit) -> CircuitOut:
    zone = circuit.zone or db.get(Zone, circuit.zone_id)
    churches_count = db.scalar(select(func.count(Church.id)).where(Church.circuit_id == circuit.id)) or 0
    delegates_count = db.scalar(select(func.count(Delegate.id)).where(Delegate.circuit_id == circuit.id)) or 0
    return CircuitOut(
        id=circuit.id,
        circuit_name=circuit.circuit_name,
        zone_id=circuit.zone_id,
        zone_name=zone.zone_name if zone else "",
        churches_count=churches_count,
        delegates_count=delegates_count,
    )


def _church_to_out(db: Session, church: Church) -> ChurchOut:
    circuit = church.circuit or db.get(Circuit, church.circuit_id)
    zone = (circuit.zone if circuit else None) or (db.get(Zone, circuit.zone_id) if circuit else None)
    delegates_count = db.scalar(select(func.count(Delegate.id)).where(Delegate.church_id == church.id)) or 0
    return ChurchOut(
        id=church.id,
        church_name=church.church_name,
        circuit_id=church.circuit_id,
        circuit_name=circuit.circuit_name if circuit else "",
        zone_id=zone.id if zone else 0,
        zone_name=zone.zone_name if zone else "",
        delegates_count=delegates_count,
        contribution_paid=bool(church.contribution_paid),
        contribution_amount=church.contribution_amount,
        contribution_paid_at=church.contribution_paid_at,
        contribution_notes=church.contribution_notes,
        contribution_receipt_number=church.contribution_receipt_number,
    )


# ---------------------------------------------------------------------------
# Public Organization Endpoints (No Auth)
# ---------------------------------------------------------------------------


@router.get("/api/public/zones", response_model=list[PublicZoneOut])
def public_list_zones(db: Session = Depends(get_db)) -> list[PublicZoneOut]:
    zones = db.scalars(select(Zone).order_by(Zone.id.asc())).all()
    return [PublicZoneOut.model_validate(z) for z in zones]


@router.get("/api/public/circuits", response_model=list[PublicCircuitOut])
def public_list_circuits(
    zone_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[PublicCircuitOut]:
    stmt = select(Circuit).order_by(Circuit.id.asc())
    if zone_id is not None:
        stmt = stmt.where(Circuit.zone_id == zone_id)
    circuits = db.scalars(stmt).all()
    return [PublicCircuitOut.model_validate(c) for c in circuits]


@router.get("/api/public/churches", response_model=list[PublicChurchOut])
def public_list_churches(
    circuit_id: int | None = Query(default=None),
    zone_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[PublicChurchOut]:
    stmt = select(Church).order_by(Church.church_name.asc())
    if circuit_id is not None:
        stmt = stmt.where(Church.circuit_id == circuit_id)
    if zone_id is not None:
        stmt = stmt.join(Circuit, Church.circuit_id == Circuit.id).where(Circuit.zone_id == zone_id)
    churches = db.scalars(stmt).all()
    return [PublicChurchOut.model_validate(ch) for ch in churches]


# ---------------------------------------------------------------------------
# Admin Zones CRUD (Bearer Required)
# ---------------------------------------------------------------------------


@router.get("/api/zones", response_model=list[ZoneOut])
def list_zones(
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> list[ZoneOut]:
    stmt = select(Zone).order_by(Zone.id.asc())
    if search and search.strip():
        stmt = stmt.where(func.lower(Zone.zone_name).contains(search.strip().lower()))
    zones = db.scalars(stmt).all()

    circuit_counts = dict(
        db.execute(select(Circuit.zone_id, func.count(Circuit.id)).group_by(Circuit.zone_id)).all()
    )
    delegate_counts = dict(
        db.execute(select(Delegate.zone_id, func.count(Delegate.id)).group_by(Delegate.zone_id)).all()
    )

    return [
        ZoneOut(
            id=z.id,
            zone_name=z.zone_name,
            circuits_count=circuit_counts.get(z.id, 0),
            delegates_count=delegate_counts.get(z.id, 0),
        )
        for z in zones
    ]


@router.post("/api/zones", response_model=ZoneOut, status_code=status.HTTP_201_CREATED)
def create_zone(
    payload: ZoneCreate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> ZoneOut:
    existing = db.scalar(
        select(Zone.id).where(func.lower(Zone.zone_name) == payload.zone_name.lower())
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Zone '{payload.zone_name}' already exists.",
        )

    zone = Zone(zone_name=payload.zone_name)
    db.add(zone)
    db.commit()
    db.refresh(zone)
    return _zone_to_out(db, zone)


@router.put("/api/zones/{zone_id}", response_model=ZoneOut)
def update_zone(
    zone_id: int,
    payload: ZoneUpdate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> ZoneOut:
    zone = db.get(Zone, zone_id)
    if zone is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Zone not found.")

    dup = db.scalar(
        select(Zone.id).where(
            func.lower(Zone.zone_name) == payload.zone_name.lower(),
            Zone.id != zone_id,
        )
    )
    if dup is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Zone '{payload.zone_name}' already exists.",
        )

    zone.zone_name = payload.zone_name
    db.commit()
    db.refresh(zone)
    return _zone_to_out(db, zone)


@router.delete("/api/zones/{zone_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_zone(
    zone_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Response:
    zone = db.get(Zone, zone_id)
    if zone is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Zone not found.")

    try:
        db.delete(zone)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete zone because delegates or pre-registrations are linked to it.",
        ) from exc

    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------------------
# Admin Circuits CRUD (Bearer Required)
# ---------------------------------------------------------------------------


@router.get("/api/circuits", response_model=list[CircuitOut])
def list_circuits(
    zone_id: int | None = Query(default=None),
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> list[CircuitOut]:
    stmt = select(Circuit).options(joinedload(Circuit.zone)).order_by(Circuit.id.asc())
    if zone_id is not None:
        stmt = stmt.where(Circuit.zone_id == zone_id)
    if search and search.strip():
        stmt = stmt.where(func.lower(Circuit.circuit_name).contains(search.strip().lower()))
    circuits = db.scalars(stmt).all()

    church_counts = dict(
        db.execute(select(Church.circuit_id, func.count(Church.id)).group_by(Church.circuit_id)).all()
    )
    delegate_counts = dict(
        db.execute(
            select(Delegate.circuit_id, func.count(Delegate.id)).group_by(Delegate.circuit_id)
        ).all()
    )

    return [
        CircuitOut(
            id=c.id,
            circuit_name=c.circuit_name,
            zone_id=c.zone_id,
            zone_name=c.zone.zone_name if c.zone else "",
            churches_count=church_counts.get(c.id, 0),
            delegates_count=delegate_counts.get(c.id, 0),
        )
        for c in circuits
    ]


@router.post("/api/circuits", response_model=CircuitOut, status_code=status.HTTP_201_CREATED)
def create_circuit(
    payload: CircuitCreate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> CircuitOut:
    zone = db.get(Zone, payload.zone_id)
    if zone is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Zone with id {payload.zone_id} not found.",
        )

    existing = db.scalar(
        select(Circuit.id).where(
            func.lower(Circuit.circuit_name) == payload.circuit_name.lower(),
            Circuit.zone_id == payload.zone_id,
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Circuit '{payload.circuit_name}' already exists in {zone.zone_name}.",
        )

    circuit = Circuit(circuit_name=payload.circuit_name, zone_id=payload.zone_id)
    db.add(circuit)
    db.commit()
    db.refresh(circuit)
    return _circuit_to_out(db, circuit)


@router.put("/api/circuits/{circuit_id}", response_model=CircuitOut)
def update_circuit(
    circuit_id: int,
    payload: CircuitUpdate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> CircuitOut:
    circuit = db.get(Circuit, circuit_id)
    if circuit is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Circuit not found.")

    zone = db.get(Zone, payload.zone_id)
    if zone is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Zone with id {payload.zone_id} not found.",
        )

    dup = db.scalar(
        select(Circuit.id).where(
            func.lower(Circuit.circuit_name) == payload.circuit_name.lower(),
            Circuit.zone_id == payload.zone_id,
            Circuit.id != circuit_id,
        )
    )
    if dup is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Circuit '{payload.circuit_name}' already exists in {zone.zone_name}.",
        )

    circuit.circuit_name = payload.circuit_name
    circuit.zone_id = payload.zone_id
    db.commit()
    db.refresh(circuit)
    return _circuit_to_out(db, circuit)


@router.delete("/api/circuits/{circuit_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_circuit(
    circuit_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Response:
    circuit = db.get(Circuit, circuit_id)
    if circuit is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Circuit not found.")

    try:
        db.delete(circuit)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete circuit because delegates or pre-registrations are linked to it.",
        ) from exc

    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------------------
# Admin Churches CRUD (Bearer Required)
# ---------------------------------------------------------------------------


@router.get("/api/churches", response_model=list[ChurchOut])
def list_churches(
    circuit_id: int | None = Query(default=None),
    zone_id: int | None = Query(default=None),
    contribution_paid: bool | None = Query(default=None),
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> list[ChurchOut]:
    stmt = (
        select(Church)
        .options(joinedload(Church.circuit).joinedload(Circuit.zone))
        .order_by(Church.id.asc())
    )
    if circuit_id is not None:
        stmt = stmt.where(Church.circuit_id == circuit_id)
    if zone_id is not None:
        stmt = stmt.join(Circuit, Church.circuit_id == Circuit.id).where(Circuit.zone_id == zone_id)
    if contribution_paid is not None:
        stmt = stmt.where(Church.contribution_paid == contribution_paid)
    if search and search.strip():
        stmt = stmt.where(func.lower(Church.church_name).contains(search.strip().lower()))

    churches = db.scalars(stmt).all()

    delegate_counts = dict(
        db.execute(
            select(Delegate.church_id, func.count(Delegate.id)).group_by(Delegate.church_id)
        ).all()
    )

    return [
        ChurchOut(
            id=ch.id,
            church_name=ch.church_name,
            circuit_id=ch.circuit_id,
            circuit_name=ch.circuit.circuit_name if ch.circuit else "",
            zone_id=ch.circuit.zone_id if ch.circuit else 0,
            zone_name=ch.circuit.zone.zone_name if (ch.circuit and ch.circuit.zone) else "",
            delegates_count=delegate_counts.get(ch.id, 0),
            contribution_paid=bool(ch.contribution_paid),
            contribution_amount=ch.contribution_amount,
            contribution_paid_at=ch.contribution_paid_at,
            contribution_notes=ch.contribution_notes,
            contribution_receipt_number=ch.contribution_receipt_number,
        )
        for ch in churches
    ]


@router.post("/api/churches", response_model=ChurchOut, status_code=status.HTTP_201_CREATED)
def create_church(
    payload: ChurchCreate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> ChurchOut:
    circuit = db.get(Circuit, payload.circuit_id)
    if circuit is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Circuit with id {payload.circuit_id} not found.",
        )

    existing = db.scalar(
        select(Church.id).where(
            func.lower(Church.church_name) == payload.church_name.lower(),
            Church.circuit_id == payload.circuit_id,
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Church '{payload.church_name}' already exists in {circuit.circuit_name}.",
        )

    church = Church(church_name=payload.church_name, circuit_id=payload.circuit_id)
    db.add(church)
    db.commit()
    db.refresh(church)
    return _church_to_out(db, church)


@router.put("/api/churches/{church_id}", response_model=ChurchOut)
def update_church(
    church_id: int,
    payload: ChurchUpdate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> ChurchOut:
    church = db.get(Church, church_id)
    if church is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Church not found.")

    circuit = db.get(Circuit, payload.circuit_id)
    if circuit is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Circuit with id {payload.circuit_id} not found.",
        )

    dup = db.scalar(
        select(Church.id).where(
            func.lower(Church.church_name) == payload.church_name.lower(),
            Church.circuit_id == payload.circuit_id,
            Church.id != church_id,
        )
    )
    if dup is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Church '{payload.church_name}' already exists in {circuit.circuit_name}.",
        )

    church.church_name = payload.church_name
    church.circuit_id = payload.circuit_id
    db.commit()
    db.refresh(church)
    return _church_to_out(db, church)


@router.patch("/api/churches/{church_id}/contribution", response_model=ChurchOut)
def update_church_contribution(
    church_id: int,
    payload: ChurchContributionUpdate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> ChurchOut:
    """Toggle or update a church's contribution payment status, receipt number, amount, and notes."""
    church = db.get(Church, church_id)
    if church is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Church not found.")

    event_settings = get_or_create_event_settings(db)
    data = payload.model_dump(exclude_unset=True)

    if payload.contribution_paid:
        if "receipt_number" in payload.model_fields_set:
            resolved_receipt = normalize_optional_str(payload.receipt_number)
        else:
            resolved_receipt = (
                normalize_optional_str(church.contribution_receipt_number)
                if church.contribution_paid
                else None
            )

        if not resolved_receipt:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Receipt number is required when marking a church contribution as Paid.",
            )

        church.contribution_paid = True
        church.contribution_paid_at = church.contribution_paid_at or utcnow()
        church.contribution_receipt_number = resolved_receipt
        if "contribution_amount" in data:
            church.contribution_amount = payload.contribution_amount
        elif church.contribution_amount is None and event_settings.church_contribution_fee > 0:
            church.contribution_amount = float(event_settings.church_contribution_fee)
    else:
        church.contribution_paid = False
        church.contribution_paid_at = None
        church.contribution_receipt_number = None
        if "contribution_amount" in data:
            church.contribution_amount = payload.contribution_amount
        else:
            church.contribution_amount = None

    if "contribution_notes" in data:
        church.contribution_notes = payload.contribution_notes

    db.commit()
    db.refresh(church)
    return _church_to_out(db, church)


@router.delete("/api/churches/{church_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_church(
    church_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Response:
    church = db.get(Church, church_id)
    if church is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Church not found.")

    try:
        db.delete(church)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete church because delegates or pre-registrations are linked to it.",
        ) from exc

    return Response(status_code=status.HTTP_204_NO_CONTENT)
