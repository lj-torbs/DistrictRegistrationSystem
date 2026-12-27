"""Analytics endpoints for dashboard KPIs, zone breakdown, financials, and age distribution."""

from collections import Counter, defaultdict

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import (
    Church,
    Delegate,
    FundEntry,
    PreRegistration,
    User,
    Zone,
    compute_age_category,
)
from app.schemas import (
    VALID_ROLES,
    AgeCategoryCountItem,
    AgeChartOut,
    AgeCountItem,
    AnalyticsOverviewOut,
    RoleCountItem,
    TopChurchItem,
    ZoneChartOut,
    ZoneCountItem,
    normalize_role,
    settings_to_out,
)
from app.seed import get_or_create_event_settings

router = APIRouter(prefix="/api/analytics", tags=["Analytics"])

AGE_CATEGORY_ORDER = ("Children", "Young Teens", "Young People", "Adults")


@router.get("/overview", response_model=AnalyticsOverviewOut)
def get_analytics_overview(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> AnalyticsOverviewOut:
    event_settings = get_or_create_event_settings(db)
    pre_reg_fee = float(event_settings.pre_reg_fee)
    onsite_fee = float(event_settings.onsite_fee)

    # Fetch lightweight tuples for exact, consistent analytics & financial calculations
    delegate_rows = db.execute(
        select(
            Delegate.zone_id,
            Delegate.role,
            Delegate.age,
            Delegate.is_pk,
            Delegate.registration_type,
            Delegate.amount_paid,
            Delegate.include_food,
        )
    ).all()

    prereg_rows = db.execute(
        select(
            PreRegistration.zone_id,
            PreRegistration.role,
            PreRegistration.status,
            PreRegistration.amount_paid,
        )
    ).all()

    church_rows = db.execute(
        select(Church.contribution_paid, Church.contribution_amount)
    ).all()

    total_delegates = len(delegate_rows)
    total_pre_registrations = len(prereg_rows)
    total_churches = len(church_rows)

    total_pk = 0
    total_pastors = 0
    no_fee_count = 0
    pending_pastors = 0
    onsite_delegates_count = 0
    prereg_approved_count = 0
    pending_pre_registrations = 0
    food_included_count = 0
    food_excluded_count = 0

    onsite_amount_total = 0.0
    prereg_approved_amount_total = 0.0
    prereg_pending_amount_total = 0.0

    zone_confirmed: dict[int, int] = defaultdict(int)
    zone_onsite: dict[int, int] = defaultdict(int)
    zone_prereg_approved: dict[int, int] = defaultdict(int)
    zone_prereg_pending: dict[int, int] = defaultdict(int)
    zone_pastors: dict[int, int] = defaultdict(int)
    zone_amount: dict[int, float] = defaultdict(float)

    role_counter: Counter[str] = Counter()
    age_cat_counter: Counter[str] = Counter()

    for zone_id, role, age, is_pk, reg_type, amount_paid, include_food in delegate_rows:
        if include_food is False:
            food_excluded_count += 1
        else:
            food_included_count += 1
        norm_role = (role or "delegate").strip().lower()
        role_counter[norm_role] += 1
        if age is not None:
            age_cat_counter[compute_age_category(age)] += 1
        if is_pk:
            total_pk += 1

        is_prereg = (reg_type or "onsite").strip().lower() == "pre_registration"
        eff_amount = (
            float(amount_paid)
            if amount_paid is not None
            else (pre_reg_fee if is_prereg else onsite_fee)
        )

        zone_confirmed[zone_id] += 1
        zone_amount[zone_id] += eff_amount
        if eff_amount == 0:
            no_fee_count += 1

        if is_prereg:
            prereg_approved_count += 1
            prereg_approved_amount_total += eff_amount
            zone_prereg_approved[zone_id] += 1
        else:
            onsite_delegates_count += 1
            onsite_amount_total += eff_amount
            zone_onsite[zone_id] += 1

        if norm_role == "pastor":
            total_pastors += 1
            zone_pastors[zone_id] += 1

    # Add pending pre-registrations (approved ones already exist in delegates -> zero double-counting)
    for zone_id, role, prereg_status, amount_paid in prereg_rows:
        if (prereg_status or "").strip().lower() != "pending":
            continue
        pending_pre_registrations += 1
        eff_amount = float(amount_paid) if amount_paid is not None else pre_reg_fee
        prereg_pending_amount_total += eff_amount
        zone_prereg_pending[zone_id] += 1

        if (role or "").strip().lower() == "pastor":
            pending_pastors += 1
            zone_pastors[zone_id] += 1

    # Church contributions
    churches_paid_count = sum(1 for paid, _amt in church_rows if bool(paid))
    church_contributions_total = round(
        sum(float(amt) for paid, amt in church_rows if bool(paid) and amt is not None),
        2,
    )
    other_funds_total = round(
        float(db.scalar(select(func.coalesce(func.sum(FundEntry.amount), 0.0))) or 0.0),
        2,
    )

    can_view_finance = bool(_user.is_admin or getattr(_user, "can_view_finance", True))

    # Zone summary list
    all_zones = db.scalars(select(Zone).order_by(Zone.id.asc())).all()
    zones = [
        ZoneCountItem(
            zone_id=z.id,
            zone_name=z.zone_name,
            count=zone_confirmed.get(z.id, 0),
            onsite_count=zone_onsite.get(z.id, 0),
            prereg_approved_count=zone_prereg_approved.get(z.id, 0),
            prereg_pending_count=zone_prereg_pending.get(z.id, 0),
            combined_total=zone_confirmed.get(z.id, 0) + zone_prereg_pending.get(z.id, 0),
            pastors_count=zone_pastors.get(z.id, 0),
            total_amount=round(zone_amount.get(z.id, 0.0), 2) if can_view_finance else 0.0,
        )
        for z in all_zones
    ]

    roles = [RoleCountItem(role=r, count=role_counter.get(r, 0)) for r in VALID_ROLES]
    age_categories = [
        AgeCategoryCountItem(category=cat, count=age_cat_counter.get(cat, 0))
        for cat in AGE_CATEGORY_ORDER
    ]

    # Top church by confirmed delegate count
    top_church_row = db.execute(
        select(Church.church_name, func.count(Delegate.id).label("cnt"))
        .join(Delegate, Delegate.church_id == Church.id)
        .group_by(Church.id, Church.church_name)
        .order_by(func.count(Delegate.id).desc(), Church.church_name.asc())
        .limit(1)
    ).first()

    top_church = (
        TopChurchItem(church_name=top_church_row[0], count=top_church_row[1])
        if top_church_row
        else None
    )

    onsite_amount_total = round(onsite_amount_total, 2)
    prereg_approved_amount_total = round(prereg_approved_amount_total, 2)
    prereg_pending_amount_total = round(prereg_pending_amount_total, 2)
    confirmed_amount_total = round(onsite_amount_total + prereg_approved_amount_total, 2)
    registration_amount_total = round(confirmed_amount_total + prereg_pending_amount_total, 2)
    # Pending pre-registrations are unverified, so they never count as collected.
    grand_total_amount = round(
        confirmed_amount_total + church_contributions_total + other_funds_total, 2
    )

    if not can_view_finance:
        onsite_amount_total = 0.0
        prereg_approved_amount_total = 0.0
        prereg_pending_amount_total = 0.0
        confirmed_amount_total = 0.0
        registration_amount_total = 0.0
        church_contributions_total = 0.0
        other_funds_total = 0.0
        grand_total_amount = 0.0

    return AnalyticsOverviewOut(
        total_delegates=total_delegates,
        total_pre_registrations=total_pre_registrations,
        pending_pre_registrations=pending_pre_registrations,
        total_churches=total_churches,
        total_pk=total_pk,
        total_pastors=total_pastors,
        no_fee_count=no_fee_count,
        pending_pastors=pending_pastors,
        combined_total_delegates=total_delegates + pending_pre_registrations,
        onsite_delegates_count=onsite_delegates_count,
        prereg_approved_count=prereg_approved_count,
        food_included_count=food_included_count,
        food_excluded_count=food_excluded_count,
        onsite_amount_total=onsite_amount_total,
        prereg_approved_amount_total=prereg_approved_amount_total,
        prereg_pending_amount_total=prereg_pending_amount_total,
        confirmed_amount_total=confirmed_amount_total,
        registration_amount_total=registration_amount_total,
        churches_paid_count=churches_paid_count,
        church_contributions_total=church_contributions_total,
        other_funds_total=other_funds_total,
        grand_total_amount=grand_total_amount,
        settings=settings_to_out(event_settings),
        zones=zones,
        roles=roles,
        age_categories=age_categories,
        top_church=top_church,
    )


@router.get("/zone-chart", response_model=ZoneChartOut)
def get_zone_chart(
    role: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> ZoneChartOut:
    norm_role: str | None = None
    if role and role.strip():
        try:
            norm_role = normalize_role(role)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    all_zones = db.scalars(select(Zone).order_by(Zone.id.asc())).all()
    stmt = select(Delegate.zone_id, func.count(Delegate.id)).group_by(Delegate.zone_id)
    if norm_role is not None:
        stmt = stmt.where(func.lower(Delegate.role) == norm_role)

    counts_map = dict(db.execute(stmt).all())
    items = [
        ZoneCountItem(
            zone_id=z.id,
            zone_name=z.zone_name,
            count=counts_map.get(z.id, 0),
        )
        for z in all_zones
    ]
    total = sum(item.count for item in items)

    return ZoneChartOut(total=total, role=norm_role, items=items)


@router.get("/age-chart", response_model=AgeChartOut)
def get_age_chart(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> AgeChartOut:
    rows = db.execute(
        select(Delegate.age, func.count(Delegate.id))
        .where(Delegate.age.is_not(None))
        .group_by(Delegate.age)
        .order_by(Delegate.age.asc())
    ).all()
    return AgeChartOut(items=[AgeCountItem(age=row[0], count=row[1]) for row in rows])
