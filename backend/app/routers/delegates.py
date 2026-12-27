"""Delegates CRUD, batch creation, bulk actions, Excel export, and PDF ID cards."""

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import String, cast, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.auth import get_current_user
from app.categories import VALID_CATEGORIES, resolve_category
from app.database import get_db
from app.models import Church, Circuit, Delegate, PreRegistration, User, Zone
from app.schemas import (
    BulkDeleteResponse,
    BulkIdsRequest,
    DelegateBatchCreate,
    DelegateBatchResponse,
    DelegateCreate,
    DelegateListResponse,
    DelegateListSummary,
    DelegateOut,
    DelegateUpdate,
    delegate_to_out,
    normalize_role,
)
from app.services.excel_export import build_delegates_workbook
from app.services.pdf_cards import generate_bulk_id_cards_pdf, generate_single_id_card_pdf
from app.seed import get_or_create_event_settings
from app.utils import assert_unique_delegate, format_delegate_full_name, validate_org_hierarchy

router = APIRouter(prefix="/api/delegates", tags=["Delegates"])


def _delegate_query():
    return select(Delegate).options(
        joinedload(Delegate.zone),
        joinedload(Delegate.circuit),
        joinedload(Delegate.church),
    )


def _load_delegate_or_404(db: Session, delegate_id: int) -> Delegate:
    delegate = db.scalar(_delegate_query().where(Delegate.id == delegate_id))
    if delegate is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Delegate not found.")
    return delegate


# ---------------------------------------------------------------------------
# List & Static Sub-Routes (MUST precede /{delegate_id})
# ---------------------------------------------------------------------------


@router.get("", response_model=DelegateListResponse)
def list_delegates(
    search: str | None = Query(default=None),
    zone_id: int | None = Query(default=None),
    circuit_id: int | None = Query(default=None),
    church_id: int | None = Query(default=None),
    role: str | None = Query(default=None),
    is_pk: bool | None = Query(default=None),
    category: str | None = Query(default=None),
    include_food: bool | None = Query(default=None),
    has_fee: bool | None = Query(default=None),
    sort_by: str = Query(default="newest", pattern="^(newest|name|age|role|church|fee)$"),
    order: str = Query(default="", pattern="^(asc|desc)?$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> DelegateListResponse:
    stmt = (
        select(Delegate)
        .options(
            joinedload(Delegate.zone),
            joinedload(Delegate.circuit),
            joinedload(Delegate.church),
        )
    )
    count_stmt = select(func.count(Delegate.id))

    filters = []
    if zone_id is not None:
        filters.append(Delegate.zone_id == zone_id)
    if circuit_id is not None:
        filters.append(Delegate.circuit_id == circuit_id)
    if church_id is not None:
        filters.append(Delegate.church_id == church_id)
    if role and role.strip():
        try:
            norm_role = normalize_role(role)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        filters.append(func.lower(Delegate.role) == norm_role)
    if is_pk is not None:
        filters.append(Delegate.is_pk == is_pk)
    if include_food is not None:
        filters.append(Delegate.include_food == include_food)
    if has_fee is not None:
        fee = func.coalesce(Delegate.amount_paid, 0)
        filters.append(fee > 0 if has_fee else fee == 0)
    if category and category.strip():
        if category.strip() not in VALID_CATEGORIES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid category. Must be one of: {', '.join(VALID_CATEGORIES)}",
            )
        filters.append(Delegate.category == category.strip())

    if search and search.strip():
        term = f"%{search.strip().lower()}%"
        stmt = (
            stmt.join(Zone, Delegate.zone_id == Zone.id)
            .join(Circuit, Delegate.circuit_id == Circuit.id)
            .join(Church, Delegate.church_id == Church.id)
        )
        count_stmt = (
            count_stmt.join(Zone, Delegate.zone_id == Zone.id)
            .join(Circuit, Delegate.circuit_id == Circuit.id)
            .join(Church, Delegate.church_id == Church.id)
        )
        filters.append(
            or_(
                func.lower(Delegate.last_name).like(term),
                func.lower(Delegate.first_name).like(term),
                func.lower(func.coalesce(Delegate.middle_name, "")).like(term),
                func.lower(func.coalesce(Delegate.nickname, "")).like(term),
                func.lower(Zone.zone_name).like(term),
                func.lower(Circuit.circuit_name).like(term),
                func.lower(Church.church_name).like(term),
                cast(Delegate.id, String).like(term),
            )
        )

    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    total = db.scalar(count_stmt) or 0

    church_name_sq = (
        select(Church.church_name).where(Church.id == Delegate.church_id).scalar_subquery()
    )
    sort_columns = {
        "newest": [Delegate.id],
        "name": [func.lower(Delegate.last_name), func.lower(Delegate.first_name), Delegate.id],
        "age": [Delegate.age, Delegate.id],
        "role": [func.lower(Delegate.role), func.lower(Delegate.last_name), Delegate.id],
        "church": [func.lower(church_name_sq), func.lower(Delegate.last_name), Delegate.id],
        "fee": [func.coalesce(Delegate.amount_paid, 0), Delegate.id],
    }
    default_order = "desc" if sort_by == "newest" else "asc"
    descending = (order or default_order) == "desc"
    order_by = [c.desc() if descending else c.asc() for c in sort_columns[sort_by]]
    items = db.scalars(stmt.order_by(*order_by).offset((page - 1) * page_size).limit(page_size)).all()

    def _count(*extra) -> int:
        q = count_stmt.where(*extra) if extra else count_stmt
        return db.scalar(q) or 0

    summary = DelegateListSummary(
        pastors=_count(func.lower(Delegate.role) == "pastor"),
        pk=_count(Delegate.is_pk.is_(True)),
        no_fee=_count(func.coalesce(Delegate.amount_paid, 0) == 0),
        food_included=_count(Delegate.include_food.is_(True)),
        food_excluded=_count(Delegate.include_food.is_(False)),
    )

    return DelegateListResponse(
        items=[delegate_to_out(d) for d in items],
        total=total,
        page=page,
        page_size=page_size,
        summary=summary,
    )


@router.get("/by-ids", response_model=list[DelegateOut])
def get_delegates_by_ids(
    ids: str = Query(..., description="Comma-separated delegate IDs, e.g. 1,2,3"),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> list[DelegateOut]:
    parsed_ids: list[int] = []
    for raw in ids.split(","):
        cleaned = raw.strip()
        if not cleaned:
            continue
        try:
            parsed_ids.append(int(cleaned))
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid delegate id '{cleaned}'.",
            ) from exc

    if not parsed_ids:
        return []

    delegates = db.scalars(_delegate_query().where(Delegate.id.in_(parsed_ids))).all()
    by_id = {d.id: d for d in delegates}
    return [delegate_to_out(by_id[i]) for i in parsed_ids if i in by_id]


@router.get("/export/xlsx")
def export_delegates_xlsx(
    zone_id: int | None = Query(default=None),
    circuit_id: int | None = Query(default=None),
    church_id: int | None = Query(default=None),
    role: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Response:
    norm_role: str | None = None
    if role and role.strip():
        try:
            norm_role = normalize_role(role)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    del_stmt = _delegate_query().order_by(Delegate.id.asc())
    pre_stmt = (
        select(PreRegistration)
        .options(
            joinedload(PreRegistration.zone),
            joinedload(PreRegistration.circuit),
            joinedload(PreRegistration.church),
        )
        .order_by(PreRegistration.id.asc())
    )

    if zone_id is not None:
        del_stmt = del_stmt.where(Delegate.zone_id == zone_id)
        pre_stmt = pre_stmt.where(PreRegistration.zone_id == zone_id)
    if circuit_id is not None:
        del_stmt = del_stmt.where(Delegate.circuit_id == circuit_id)
        pre_stmt = pre_stmt.where(PreRegistration.circuit_id == circuit_id)
    if church_id is not None:
        del_stmt = del_stmt.where(Delegate.church_id == church_id)
        pre_stmt = pre_stmt.where(PreRegistration.church_id == church_id)
    if norm_role is not None:
        del_stmt = del_stmt.where(func.lower(Delegate.role) == norm_role)
        pre_stmt = pre_stmt.where(func.lower(PreRegistration.role) == norm_role)

    delegates = db.scalars(del_stmt).all()
    pre_registrations = db.scalars(pre_stmt).all()

    church_stmt = (
        select(Church)
        .options(joinedload(Church.circuit).joinedload(Circuit.zone))
        .order_by(Church.id.asc())
    )
    if circuit_id is not None:
        church_stmt = church_stmt.where(Church.circuit_id == circuit_id)
    if zone_id is not None:
        church_stmt = church_stmt.join(Circuit, Church.circuit_id == Circuit.id).where(Circuit.zone_id == zone_id)
    if church_id is not None:
        church_stmt = church_stmt.where(Church.id == church_id)

    churches = db.scalars(church_stmt).all()
    zones = db.scalars(select(Zone).order_by(Zone.id.asc())).all()
    event_settings = get_or_create_event_settings(db)

    xlsx_bytes = build_delegates_workbook(
        delegates,
        pre_registrations,
        churches=churches,
        zones=zones,
        event_settings=event_settings,
    )
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="delegates.xlsx"'},
    )


@router.post("", response_model=DelegateOut, status_code=status.HTTP_201_CREATED)
def create_delegate(
    payload: DelegateCreate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> DelegateOut:
    if not payload.include_food and not (_user.is_admin or getattr(_user, "can_toggle_food", False)):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Registration Committee or Administrators can register delegates without food.",
        )
    validate_org_hierarchy(db, payload.zone_id, payload.circuit_id, payload.church_id)
    assert_unique_delegate(
        db,
        last_name=payload.last_name,
        first_name=payload.first_name,
        suffix=payload.suffix,
        church_id=payload.church_id,
    )

    event_settings = get_or_create_event_settings(db)
    default_fee = (
        event_settings.pre_reg_fee
        if payload.registration_type == "pre_registration"
        else event_settings.onsite_fee
    )
    resolved_amount = payload.amount_paid if payload.amount_paid is not None else float(default_fee)

    delegate = Delegate(
        last_name=payload.last_name,
        first_name=payload.first_name,
        middle_name=payload.middle_name,
        suffix=payload.suffix,
        nickname=payload.nickname,
        age=payload.age,
        role=payload.role,
        is_pk=payload.is_pk,
        category=payload.category,
        concerns=payload.concerns,
        registration_type=payload.registration_type,
        amount_paid=resolved_amount,
        fee_note=payload.fee_note,
        include_food=bool(payload.include_food),
        zone_id=payload.zone_id,
        circuit_id=payload.circuit_id,
        church_id=payload.church_id,
    )
    db.add(delegate)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        full_name = format_delegate_full_name(payload.first_name, payload.last_name, payload.suffix)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Duplicate delegate: {full_name} is already registered in this church.",
        ) from exc

    loaded = _load_delegate_or_404(db, delegate.id)
    return delegate_to_out(loaded)


@router.post("/batch", response_model=DelegateBatchResponse, status_code=status.HTTP_201_CREATED)
def create_delegates_batch(
    payload: DelegateBatchCreate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> DelegateBatchResponse:
    if any(not item.include_food for item in payload.delegates) and not (
        _user.is_admin or getattr(_user, "can_toggle_food", False)
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Registration Committee or Administrators can register delegates without food.",
        )
    validate_org_hierarchy(db, payload.zone_id, payload.circuit_id, payload.church_id)

    seen_in_batch: set[tuple[str, str, str]] = set()
    for item in payload.delegates:
        key = (
            item.last_name.strip().lower(),
            item.first_name.strip().lower(),
            (item.suffix or "").strip().lower(),
        )
        if key in seen_in_batch:
            full_name = format_delegate_full_name(item.first_name, item.last_name, item.suffix)
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Duplicate delegate: {full_name} is already registered in this church.",
            )
        seen_in_batch.add(key)

        assert_unique_delegate(
            db,
            last_name=item.last_name,
            first_name=item.first_name,
            suffix=item.suffix,
            church_id=payload.church_id,
        )

    event_settings = get_or_create_event_settings(db)
    created_models: list[Delegate] = []
    for item in payload.delegates:
        default_fee = (
            event_settings.pre_reg_fee
            if item.registration_type == "pre_registration"
            else event_settings.onsite_fee
        )
        resolved_amount = item.amount_paid if item.amount_paid is not None else float(default_fee)
        delegate = Delegate(
            last_name=item.last_name,
            first_name=item.first_name,
            middle_name=item.middle_name,
            suffix=item.suffix,
            nickname=item.nickname,
            age=item.age,
            role=item.role,
            is_pk=item.is_pk,
            category=item.category,
            concerns=item.concerns,
            registration_type=item.registration_type,
            amount_paid=resolved_amount,
            fee_note=item.fee_note,
            include_food=bool(item.include_food),
            zone_id=payload.zone_id,
            circuit_id=payload.circuit_id,
            church_id=payload.church_id,
        )
        db.add(delegate)
        created_models.append(delegate)

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate delegate detected in batch registration.",
        ) from exc

    created_ids = [d.id for d in created_models]
    loaded_list = db.scalars(_delegate_query().where(Delegate.id.in_(created_ids))).all()
    by_id = {d.id: d for d in loaded_list}
    ordered_out = [delegate_to_out(by_id[i]) for i in created_ids if i in by_id]

    return DelegateBatchResponse(created=ordered_out, count=len(ordered_out))


@router.post("/bulk-delete", response_model=BulkDeleteResponse)
def bulk_delete_delegates(
    payload: BulkIdsRequest,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> BulkDeleteResponse:
    targets = db.scalars(select(Delegate).where(Delegate.id.in_(payload.ids))).all()
    deleted_count = len(targets)
    for target in targets:
        db.delete(target)
    db.commit()
    return BulkDeleteResponse(deleted=deleted_count)


@router.post("/bulk-id-cards")
def bulk_generate_id_cards(
    payload: BulkIdsRequest,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Response:
    delegates = db.scalars(_delegate_query().where(Delegate.id.in_(payload.ids))).all()
    by_id = {d.id: d for d in delegates}
    ordered = [by_id[i] for i in payload.ids if i in by_id]
    if not ordered:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No matching delegates found for the provided IDs.",
        )

    pdf_bytes = generate_bulk_id_cards_pdf(ordered)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="delegate_ids.pdf"'},
    )


# ---------------------------------------------------------------------------
# Parameterized Delegate Routes (/{delegate_id})
# ---------------------------------------------------------------------------


@router.get("/{delegate_id}", response_model=DelegateOut)
def get_delegate(
    delegate_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> DelegateOut:
    delegate = _load_delegate_or_404(db, delegate_id)
    return delegate_to_out(delegate)


@router.put("/{delegate_id}", response_model=DelegateOut)
def update_delegate(
    delegate_id: int,
    payload: DelegateUpdate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> DelegateOut:
    delegate = _load_delegate_or_404(db, delegate_id)
    data = payload.model_dump(exclude_unset=True)

    if (
        "include_food" in data
        and data["include_food"] is not None
        and bool(data["include_food"]) != bool(getattr(delegate, "include_food", True))
        and not (_user.is_admin or getattr(_user, "can_toggle_food", False))
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Registration Committee or Administrators can change the food option.",
        )

    new_zone_id = data.get("zone_id", delegate.zone_id)
    new_circuit_id = data.get("circuit_id", delegate.circuit_id)
    new_church_id = data.get("church_id", delegate.church_id)
    validate_org_hierarchy(db, new_zone_id, new_circuit_id, new_church_id)

    new_last_name = data.get("last_name", delegate.last_name)
    new_first_name = data.get("first_name", delegate.first_name)
    new_suffix = data.get("suffix", delegate.suffix)

    assert_unique_delegate(
        db,
        last_name=new_last_name,
        first_name=new_first_name,
        suffix=new_suffix,
        church_id=new_church_id,
        exclude_delegate_id=delegate.id,
    )

    if "category" in data or "age" in data or "is_pk" in data:
        try:
            current_category = data.get("category", delegate.category)
            if data.get("is_pk") is False and "category" not in data and current_category == "pk":
                current_category = None  # unticking PK also clears the PK category
            data["category"], data["is_pk"] = resolve_category(
                current_category,
                data.get("age", delegate.age),
                bool(data.get("is_pk", delegate.is_pk)),
            )
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    for field_name, value in data.items():
        if field_name == "concerns" and (value is None or not str(value).strip()):
            value = "NA"
        setattr(delegate, field_name, value)

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        full_name = format_delegate_full_name(new_first_name, new_last_name, new_suffix)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Duplicate delegate: {full_name} is already registered in this church.",
        ) from exc

    refreshed = _load_delegate_or_404(db, delegate.id)
    return delegate_to_out(refreshed)


@router.delete("/{delegate_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_delegate(
    delegate_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Response:
    delegate = db.get(Delegate, delegate_id)
    if delegate is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Delegate not found.")
    db.delete(delegate)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{delegate_id}/id-card")
def get_delegate_id_card(
    delegate_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Response:
    delegate = _load_delegate_or_404(db, delegate_id)
    pdf_bytes = generate_single_id_card_pdf(delegate)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="delegate_{delegate.id:04d}_id_card.pdf"'
        },
    )
