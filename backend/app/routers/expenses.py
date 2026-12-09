"""Expenses, Budget Categories, Working Committee, Vouchers, Cash Flow, and ReportLab PDF endpoints."""

from collections import defaultdict
import json

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.auth import get_current_user, require_finance_access
from app.database import get_db
from app.models import (
    BudgetCategory,
    Church,
    Delegate,
    ExpenseVoucher,
    FundEntry,
    PreRegistration,
    User,
    Zone,
    utcnow,
)
from app.schemas import (
    BudgetCategoryOut,
    BudgetCategoryUpdate,
    CashFlowSummaryOut,
    ExpenseVoucherCreate,
    ExpenseVoucherOut,
    ExpenseVoucherSukliUpdate,
    ExpenseVoucherUpdate,
    FundEntryCreate,
    FundEntryOut,
    FundEntryUpdate,
    WorkingCommitteeMemberOut,
    ZoneCountItem,
    budget_category_to_out,
    fund_entry_to_out,
    voucher_to_out,
)
from app.seed import ensure_budget_categories_seeded, get_or_create_event_settings
from app.services.pdf_reports import (
    SummaryReportData,
    generate_summary_pdf,
    generate_voucher_pdf,
)

router = APIRouter(
    prefix="/api/expenses",
    tags=["Expenses & Cash Flow"],
    dependencies=[Depends(require_finance_access)],
)

VOUCHER_PREFIX = "V-2026-"


def _compute_category_spent_map(db: Session) -> dict[str, float]:
    """Sum net_amount per uppercase expense_type across all vouchers."""
    rows = db.execute(
        select(
            ExpenseVoucher.expense_type,
            ExpenseVoucher.amount,
            ExpenseVoucher.change_returned,
        )
    ).all()
    spent_map: dict[str, float] = defaultdict(float)
    for exp_type, amount, change_returned in rows:
        key = (exp_type or "").strip().upper()
        if not key:
            continue
        net = float(amount or 0.0) - float(change_returned or 0.0)
        spent_map[key] += net
    return {k: round(v, 2) for k, v in spent_map.items()}


def _resolve_budget_category_name(db: Session, expense_type: str) -> str:
    """Validate expense_type against BudgetCategory case-insensitively and return canonical name."""
    cleaned = (expense_type or "").strip()
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Expense category cannot be blank.",
        )
    cat = db.scalar(
        select(BudgetCategory).where(func.upper(BudgetCategory.name) == cleaned.upper())
    )
    if cat is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Unknown expense category '{expense_type}'.",
        )
    return cat.name.upper()


def _validate_working_committee_delegate(
    db: Session, delegate_id: int, field_label: str
) -> Delegate:
    """Ensure the referenced delegate exists and currently holds the Working Committee role."""
    delegate = db.get(Delegate, delegate_id)
    if delegate is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"{field_label} delegate (id={delegate_id}) does not exist.",
        )
    if (delegate.role or "").strip().lower() != "working committee":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"{field_label} must be a registered Working Committee delegate.",
        )
    return delegate


def _generate_next_voucher_number(db: Session) -> str:
    """Compute next sequential V-2026-XXXX voucher number from existing rows."""
    existing_numbers = db.scalars(
        select(ExpenseVoucher.voucher_number).where(
            ExpenseVoucher.voucher_number.like(f"{VOUCHER_PREFIX}%")
        )
    ).all()
    max_suffix = 0
    prefix_len = len(VOUCHER_PREFIX)
    for num in existing_numbers:
        if not num or not num.startswith(VOUCHER_PREFIX):
            continue
        suffix = num[prefix_len:].strip()
        if suffix.isdigit():
            val = int(suffix)
            if val > max_suffix:
                max_suffix = val
    next_num = max_suffix + 1
    return f"{VOUCHER_PREFIX}{next_num:04d}"


def _build_cash_flow_and_report_context(db: Session) -> tuple[CashFlowSummaryOut, SummaryReportData]:
    """Compute live cash flow totals, budget categories, registration breakdown, and vouchers."""
    ensure_budget_categories_seeded(db)
    event_settings = get_or_create_event_settings(db)
    pre_reg_fee = float(event_settings.pre_reg_fee)
    onsite_fee = float(event_settings.onsite_fee)

    delegate_rows = db.execute(
        select(
            Delegate.zone_id,
            Delegate.role,
            Delegate.is_pk,
            Delegate.registration_type,
            Delegate.amount_paid,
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

    onsite_count = 0
    prereg_approved_count = 0
    prereg_pending_count = 0
    total_pastors = 0
    total_working_committee = 0
    total_pk = 0

    onsite_amount_total = 0.0
    prereg_approved_amount_total = 0.0
    prereg_pending_amount_total = 0.0

    zone_onsite: dict[int, int] = defaultdict(int)
    zone_prereg_approved: dict[int, int] = defaultdict(int)
    zone_prereg_pending: dict[int, int] = defaultdict(int)
    zone_pastors: dict[int, int] = defaultdict(int)
    zone_amount: dict[int, float] = defaultdict(float)

    for zone_id, role, is_pk, reg_type, amount_paid in delegate_rows:
        norm_role = (role or "delegate").strip().lower()
        if is_pk:
            total_pk += 1
        if norm_role == "working committee":
            total_working_committee += 1

        is_prereg = (reg_type or "onsite").strip().lower() == "pre_registration"
        eff_amount = (
            float(amount_paid)
            if amount_paid is not None
            else (pre_reg_fee if is_prereg else onsite_fee)
        )
        zone_amount[zone_id] += eff_amount

        if is_prereg:
            prereg_approved_count += 1
            prereg_approved_amount_total += eff_amount
            zone_prereg_approved[zone_id] += 1
        else:
            onsite_count += 1
            onsite_amount_total += eff_amount
            zone_onsite[zone_id] += 1

        if norm_role == "pastor":
            total_pastors += 1
            zone_pastors[zone_id] += 1

    for zone_id, role, prereg_status, amount_paid in prereg_rows:
        if (prereg_status or "").strip().lower() != "pending":
            continue
        prereg_pending_count += 1
        eff_amount = float(amount_paid) if amount_paid is not None else pre_reg_fee
        prereg_pending_amount_total += eff_amount
        zone_prereg_pending[zone_id] += 1
        zone_amount[zone_id] += eff_amount

        norm_role = (role or "").strip().lower()
        if norm_role == "pastor":
            total_pastors += 1
            zone_pastors[zone_id] += 1
        elif norm_role == "working committee":
            total_working_committee += 1

    total_churches = len(church_rows)
    churches_paid_count = sum(1 for paid, _amt in church_rows if bool(paid))
    church_contributions_total = round(
        sum(float(amt) for paid, amt in church_rows if bool(paid) and amt is not None),
        2,
    )
    other_funds_total = round(
        float(db.scalar(select(func.coalesce(func.sum(FundEntry.amount), 0.0))) or 0.0),
        2,
    )

    onsite_amount_total = round(onsite_amount_total, 2)
    prereg_approved_amount_total = round(prereg_approved_amount_total, 2)
    prereg_pending_amount_total = round(prereg_pending_amount_total, 2)
    confirmed_registrations_total = round(onsite_amount_total + prereg_approved_amount_total, 2)
    registration_amount_total = round(
        confirmed_registrations_total + prereg_pending_amount_total, 2
    )
    total_cash_in = round(
        registration_amount_total + church_contributions_total + other_funds_total, 2
    )
    confirmed_cash_in = round(
        confirmed_registrations_total + church_contributions_total + other_funds_total, 2
    )

    vouchers = db.scalars(select(ExpenseVoucher).order_by(ExpenseVoucher.id.asc())).all()
    total_gross_released = round(sum(float(v.amount or 0.0) for v in vouchers), 2)
    total_change_returned = round(sum(float(v.change_returned or 0.0) for v in vouchers), 2)
    total_net_expenses = round(total_gross_released - total_change_returned, 2)

    # Negative ending cash balances are explicitly allowed and never clamped/blocked
    ending_cash_balance = round(total_cash_in - total_net_expenses, 2)
    confirmed_ending_cash_balance = round(confirmed_cash_in - total_net_expenses, 2)

    spent_map: dict[str, float] = defaultdict(float)
    for v in vouchers:
        key = (v.expense_type or "").strip().upper()
        if key:
            spent_map[key] += float(v.amount or 0.0) - float(v.change_returned or 0.0)

    db_categories = db.scalars(
        select(BudgetCategory).order_by(BudgetCategory.sort_order.asc(), BudgetCategory.id.asc())
    ).all()
    categories = [
        budget_category_to_out(cat, round(spent_map.get(cat.name.upper(), 0.0), 2))
        for cat in db_categories
    ]
    total_budget_allocated = round(sum(c.allocated_amount for c in categories), 2)

    cash_flow = CashFlowSummaryOut(
        onsite_amount_total=onsite_amount_total,
        prereg_approved_amount_total=prereg_approved_amount_total,
        prereg_pending_amount_total=prereg_pending_amount_total,
        confirmed_registrations_total=confirmed_registrations_total,
        registration_amount_total=registration_amount_total,
        church_contributions_total=church_contributions_total,
        other_funds_total=other_funds_total,
        total_cash_in=total_cash_in,
        confirmed_cash_in=confirmed_cash_in,
        total_gross_released=total_gross_released,
        total_change_returned=total_change_returned,
        total_net_expenses=total_net_expenses,
        ending_cash_balance=ending_cash_balance,
        confirmed_ending_cash_balance=confirmed_ending_cash_balance,
        total_budget_allocated=total_budget_allocated,
        vouchers_count=len(vouchers),
        categories=categories,
    )

    all_zones = db.scalars(select(Zone).order_by(Zone.id.asc())).all()
    zones = [
        ZoneCountItem(
            zone_id=z.id,
            zone_name=z.zone_name,
            count=zone_onsite.get(z.id, 0) + zone_prereg_approved.get(z.id, 0),
            onsite_count=zone_onsite.get(z.id, 0),
            prereg_approved_count=zone_prereg_approved.get(z.id, 0),
            prereg_pending_count=zone_prereg_pending.get(z.id, 0),
            combined_total=(
                zone_onsite.get(z.id, 0)
                + zone_prereg_approved.get(z.id, 0)
                + zone_prereg_pending.get(z.id, 0)
            ),
            pastors_count=zone_pastors.get(z.id, 0),
            total_amount=round(zone_amount.get(z.id, 0.0), 2),
        )
        for z in all_zones
    ]

    combined_total_delegates = onsite_count + prereg_approved_count + prereg_pending_count
    report_data = SummaryReportData(
        event_settings=event_settings,
        onsite_count=onsite_count,
        prereg_approved_count=prereg_approved_count,
        prereg_pending_count=prereg_pending_count,
        combined_total_delegates=combined_total_delegates,
        total_pastors=total_pastors,
        total_working_committee=total_working_committee,
        total_pk=total_pk,
        zones=zones,
        churches_paid_count=churches_paid_count,
        total_churches=total_churches,
        cash_flow=cash_flow,
        categories=categories,
        vouchers=vouchers,
    )
    return cash_flow, report_data


# ---------------------------------------------------------------------------
# Budget Categories
# ---------------------------------------------------------------------------


@router.get("/categories", response_model=list[BudgetCategoryOut])
def list_budget_categories(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> list[BudgetCategoryOut]:
    ensure_budget_categories_seeded(db)
    spent_map = _compute_category_spent_map(db)
    categories = db.scalars(
        select(BudgetCategory).order_by(BudgetCategory.sort_order.asc(), BudgetCategory.id.asc())
    ).all()
    return [budget_category_to_out(cat, spent_map.get(cat.name.upper(), 0.0)) for cat in categories]


@router.put("/categories/{category_id}", response_model=BudgetCategoryOut)
def update_budget_category(
    category_id: int,
    payload: BudgetCategoryUpdate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> BudgetCategoryOut:
    ensure_budget_categories_seeded(db)
    category = db.get(BudgetCategory, category_id)
    if category is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Budget category not found.",
        )
    category.allocated_amount = round(float(payload.allocated_amount), 2)
    category.updated_at = utcnow()
    db.commit()
    db.refresh(category)

    spent_map = _compute_category_spent_map(db)
    return budget_category_to_out(category, spent_map.get(category.name.upper(), 0.0))


# ---------------------------------------------------------------------------
# Working Committee Delegates
# ---------------------------------------------------------------------------


@router.get("/working-committee", response_model=list[WorkingCommitteeMemberOut])
def list_working_committee(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> list[WorkingCommitteeMemberOut]:
    delegates = db.scalars(
        select(Delegate)
        .options(joinedload(Delegate.church), joinedload(Delegate.zone))
        .where(func.lower(Delegate.role) == "working committee")
        .order_by(Delegate.last_name.asc(), Delegate.first_name.asc(), Delegate.id.asc())
    ).all()
    return [
        WorkingCommitteeMemberOut(
            id=d.id,
            full_name=d.full_name,
            nickname=d.nickname,
            church_name=d.church.church_name if d.church else "",
            zone_name=d.zone.zone_name if d.zone else "",
        )
        for d in delegates
    ]


# ---------------------------------------------------------------------------
# Expense Vouchers CRUD & Sukli
# ---------------------------------------------------------------------------


@router.get("/vouchers", response_model=list[ExpenseVoucherOut])
def list_vouchers(
    expense_type: str | None = Query(default=None),
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> list[ExpenseVoucherOut]:
    ensure_budget_categories_seeded(db)
    stmt = select(ExpenseVoucher)

    if expense_type and expense_type.strip():
        stmt = stmt.where(func.upper(ExpenseVoucher.expense_type) == expense_type.strip().upper())

    if search and search.strip():
        term = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(ExpenseVoucher.voucher_number).like(term),
                func.lower(ExpenseVoucher.received_by).like(term),
                func.lower(func.coalesce(ExpenseVoucher.remarks, "")).like(term),
                func.lower(ExpenseVoucher.prepared_by).like(term),
                func.lower(ExpenseVoucher.approved_by).like(term),
                func.lower(ExpenseVoucher.receipt_numbers).like(term),
            )
        )

    vouchers = db.scalars(stmt.order_by(ExpenseVoucher.id.desc())).all()
    return [voucher_to_out(v) for v in vouchers]


@router.post("/vouchers", response_model=ExpenseVoucherOut, status_code=status.HTTP_201_CREATED)
def create_voucher(
    payload: ExpenseVoucherCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ExpenseVoucherOut:
    ensure_budget_categories_seeded(db)

    canonical_expense_type = _resolve_budget_category_name(db, payload.expense_type)
    prepared_delegate = _validate_working_committee_delegate(
        db, payload.prepared_by_delegate_id, "Prepared By"
    )
    approved_delegate = _validate_working_committee_delegate(
        db, payload.approved_by_delegate_id, "Approved By"
    )

    amount = round(float(payload.amount), 2)
    change_returned = round(float(payload.change_returned), 2)
    if change_returned > amount:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Change returned (sukli) cannot exceed amount released.",
        )

    received_by = payload.received_by.strip()
    if not received_by:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Received By cannot be blank.",
        )

    voucher_date = payload.voucher_date or utcnow()
    receipts_json = json.dumps(payload.receipt_numbers)
    prepared_name = prepared_delegate.full_name
    approved_name = approved_delegate.full_name

    for attempt in range(3):
        voucher_number = _generate_next_voucher_number(db)
        voucher = ExpenseVoucher(
            voucher_number=voucher_number,
            voucher_date=voucher_date,
            expense_type=canonical_expense_type,
            receipt_numbers=receipts_json,
            prepared_by_delegate_id=prepared_delegate.id,
            prepared_by=prepared_name,
            approved_by_delegate_id=approved_delegate.id,
            approved_by=approved_name,
            received_by=received_by,
            remarks=payload.remarks,
            amount=amount,
            change_returned=change_returned,
            created_by_user_id=current_user.id,
        )
        db.add(voucher)
        try:
            db.commit()
            db.refresh(voucher)
            return voucher_to_out(voucher)
        except IntegrityError as exc:
            db.rollback()
            if attempt == 2:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Unable to allocate unique voucher number. Please retry.",
                ) from exc

    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Failed to create expense voucher.",
    )


@router.get("/vouchers/{voucher_id}", response_model=ExpenseVoucherOut)
def get_voucher(
    voucher_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> ExpenseVoucherOut:
    voucher = db.get(ExpenseVoucher, voucher_id)
    if voucher is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Expense voucher not found.",
        )
    return voucher_to_out(voucher)


@router.put("/vouchers/{voucher_id}", response_model=ExpenseVoucherOut)
def update_voucher(
    voucher_id: int,
    payload: ExpenseVoucherUpdate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> ExpenseVoucherOut:
    ensure_budget_categories_seeded(db)
    voucher = db.get(ExpenseVoucher, voucher_id)
    if voucher is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Expense voucher not found.",
        )

    fields_set = payload.model_fields_set

    if "voucher_date" in fields_set and payload.voucher_date is not None:
        voucher.voucher_date = payload.voucher_date

    if "expense_type" in fields_set and payload.expense_type is not None:
        voucher.expense_type = _resolve_budget_category_name(db, payload.expense_type)

    if "receipt_numbers" in fields_set and payload.receipt_numbers is not None:
        voucher.receipt_numbers = json.dumps(payload.receipt_numbers)

    # Preserve existing Prepared By snapshot if omitted, None, or unchanged
    if (
        "prepared_by_delegate_id" in fields_set
        and payload.prepared_by_delegate_id is not None
        and payload.prepared_by_delegate_id != voucher.prepared_by_delegate_id
    ):
        prep_delegate = _validate_working_committee_delegate(
            db, payload.prepared_by_delegate_id, "Prepared By"
        )
        voucher.prepared_by_delegate_id = prep_delegate.id
        voucher.prepared_by = prep_delegate.full_name

    # Preserve existing Approved By snapshot if omitted, None, or unchanged
    if (
        "approved_by_delegate_id" in fields_set
        and payload.approved_by_delegate_id is not None
        and payload.approved_by_delegate_id != voucher.approved_by_delegate_id
    ):
        appr_delegate = _validate_working_committee_delegate(
            db, payload.approved_by_delegate_id, "Approved By"
        )
        voucher.approved_by_delegate_id = appr_delegate.id
        voucher.approved_by = appr_delegate.full_name

    if "received_by" in fields_set and payload.received_by is not None:
        cleaned_received = payload.received_by.strip()
        if not cleaned_received:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Received By cannot be blank.",
            )
        voucher.received_by = cleaned_received

    if "remarks" in fields_set:
        voucher.remarks = payload.remarks

    new_amount = (
        round(float(payload.amount), 2)
        if ("amount" in fields_set and payload.amount is not None)
        else round(float(voucher.amount or 0.0), 2)
    )
    new_change = (
        round(float(payload.change_returned), 2)
        if ("change_returned" in fields_set and payload.change_returned is not None)
        else round(float(voucher.change_returned or 0.0), 2)
    )

    if new_change > new_amount:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Change returned (sukli) cannot exceed amount released.",
        )

    voucher.amount = new_amount
    voucher.change_returned = new_change
    voucher.updated_at = utcnow()
    db.commit()
    db.refresh(voucher)
    return voucher_to_out(voucher)


@router.patch("/vouchers/{voucher_id}/sukli", response_model=ExpenseVoucherOut)
def update_voucher_sukli(
    voucher_id: int,
    payload: ExpenseVoucherSukliUpdate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> ExpenseVoucherOut:
    voucher = db.get(ExpenseVoucher, voucher_id)
    if voucher is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Expense voucher not found.",
        )

    new_sukli = round(float(payload.change_returned), 2)
    voucher_amount = round(float(voucher.amount or 0.0), 2)
    if new_sukli > voucher_amount:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Change returned (sukli) cannot exceed amount released.",
        )

    voucher.change_returned = new_sukli
    voucher.updated_at = utcnow()
    db.commit()
    db.refresh(voucher)
    return voucher_to_out(voucher)


@router.delete("/vouchers/{voucher_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_voucher(
    voucher_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Response:
    voucher = db.get(ExpenseVoucher, voucher_id)
    if voucher is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Expense voucher not found.",
        )
    db.delete(voucher)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------------------
# Cash Flow Summary & Printable ReportLab PDFs
# ---------------------------------------------------------------------------


@router.get("/cash-flow", response_model=CashFlowSummaryOut)
def get_cash_flow_summary(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> CashFlowSummaryOut:
    cash_flow, _report_data = _build_cash_flow_and_report_context(db)
    return cash_flow


@router.get("/vouchers/{voucher_id}/pdf")
def download_voucher_pdf(
    voucher_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Response:
    voucher = db.get(ExpenseVoucher, voucher_id)
    if voucher is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Expense voucher not found.",
        )
    event_settings = get_or_create_event_settings(db)
    pdf_bytes = generate_voucher_pdf(voucher, event_name=event_settings.event_name)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="voucher_{voucher.voucher_number}.pdf"'
        },
    )


@router.get("/summary-pdf")
def download_summary_pdf(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Response:
    _cash_flow, report_data = _build_cash_flow_and_report_context(db)
    pdf_bytes = generate_summary_pdf(report_data)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'inline; filename="sidlak_2026_cash_flow_summary.pdf"'
        },
    )


# ---------------------------------------------------------------------------
# Additional Funds / Income Entries (Tithes & Offering, Merchandise, etc.)
# ---------------------------------------------------------------------------


@router.get("/funds", response_model=list[FundEntryOut])
def list_fund_entries(
    category: str | None = Query(default=None),
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _user: User = Depends(require_finance_access),
) -> list[FundEntryOut]:
    stmt = select(FundEntry)
    if category and category.strip():
        stmt = stmt.where(func.lower(FundEntry.category) == category.strip().lower())
    if search and search.strip():
        term = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(FundEntry.category).like(term),
                func.lower(FundEntry.recorded_by).like(term),
                func.lower(func.coalesce(FundEntry.reference_number, "")).like(term),
                func.lower(func.coalesce(FundEntry.notes, "")).like(term),
            )
        )
    entries = db.scalars(stmt.order_by(FundEntry.entry_date.desc(), FundEntry.id.desc())).all()
    return [fund_entry_to_out(e) for e in entries]


@router.post("/funds", response_model=FundEntryOut, status_code=status.HTTP_201_CREATED)
def create_fund_entry(
    payload: FundEntryCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_finance_access),
) -> FundEntryOut:
    entry = FundEntry(
        category=payload.category,
        amount=round(float(payload.amount), 2),
        entry_date=payload.entry_date or utcnow(),
        reference_number=payload.reference_number,
        recorded_by=payload.recorded_by,
        notes=payload.notes,
        created_by_user_id=current_user.id,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return fund_entry_to_out(entry)


@router.put("/funds/{fund_id}", response_model=FundEntryOut)
def update_fund_entry(
    fund_id: int,
    payload: FundEntryUpdate,
    db: Session = Depends(get_db),
    _user: User = Depends(require_finance_access),
) -> FundEntryOut:
    entry = db.get(FundEntry, fund_id)
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Fund entry not found.",
        )
    fields_set = payload.model_fields_set
    if "category" in fields_set and payload.category is not None:
        entry.category = payload.category
    if "amount" in fields_set and payload.amount is not None:
        entry.amount = round(float(payload.amount), 2)
    if "entry_date" in fields_set and payload.entry_date is not None:
        entry.entry_date = payload.entry_date
    if "reference_number" in fields_set:
        entry.reference_number = payload.reference_number
    if "recorded_by" in fields_set and payload.recorded_by is not None:
        entry.recorded_by = payload.recorded_by
    if "notes" in fields_set:
        entry.notes = payload.notes
    entry.updated_at = utcnow()
    db.commit()
    db.refresh(entry)
    return fund_entry_to_out(entry)
