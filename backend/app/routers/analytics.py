"""Analytics endpoints for dashboard KPIs, zone charts, and age distribution."""

from collections import Counter

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import Church, Delegate, PreRegistration, User, Zone, compute_age_category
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
)

router = APIRouter(prefix="/api/analytics", tags=["Analytics"])

AGE_CATEGORY_ORDER = ("Children", "Young Teens", "Young People", "Adults")


@router.get("/overview", response_model=AnalyticsOverviewOut)
def get_analytics_overview(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> AnalyticsOverviewOut:
    total_delegates = db.scalar(select(func.count(Delegate.id))) or 0
    total_pre_registrations = db.scalar(select(func.count(PreRegistration.id))) or 0
    pending_pre_registrations = (
        db.scalar(
            select(func.count(PreRegistration.id)).where(
                func.lower(PreRegistration.status) == "pending"
            )
        )
        or 0
    )
    total_churches = db.scalar(select(func.count(Church.id))) or 0
    total_pk = db.scalar(select(func.count(Delegate.id)).where(Delegate.is_pk.is_(True))) or 0

    # Zone distribution across all zones
    all_zones = db.scalars(select(Zone).order_by(Zone.id.asc())).all()
    zone_count_map = dict(
        db.execute(select(Delegate.zone_id, func.count(Delegate.id)).group_by(Delegate.zone_id)).all()
    )
    zones = [
        ZoneCountItem(
            zone_id=z.id,
            zone_name=z.zone_name,
            count=zone_count_map.get(z.id, 0),
        )
        for z in all_zones
    ]

    # Role distribution across all standard roles
    role_rows = db.execute(
        select(func.lower(Delegate.role), func.count(Delegate.id)).group_by(func.lower(Delegate.role))
    ).all()
    role_map = {r[0]: r[1] for r in role_rows if r[0]}
    roles = [RoleCountItem(role=r, count=role_map.get(r, 0)) for r in VALID_ROLES]

    # Age category distribution
    ages = db.scalars(select(Delegate.age)).all()
    cat_counter = Counter(compute_age_category(age) for age in ages)
    age_categories = [
        AgeCategoryCountItem(category=cat, count=cat_counter.get(cat, 0))
        for cat in AGE_CATEGORY_ORDER
    ]

    # Top church by delegate count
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

    return AnalyticsOverviewOut(
        total_delegates=total_delegates,
        total_pre_registrations=total_pre_registrations,
        pending_pre_registrations=pending_pre_registrations,
        total_churches=total_churches,
        total_pk=total_pk,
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
        .group_by(Delegate.age)
        .order_by(Delegate.age.asc())
    ).all()
    return AgeChartOut(items=[AgeCountItem(age=row[0], count=row[1]) for row in rows])
