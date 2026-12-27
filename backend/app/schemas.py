"""Pydantic v2 request and response schemas strictly matching API_CONTRACT.md."""

from datetime import datetime, timezone
import json
from typing import Literal

from pydantic import AliasChoices, BaseModel, ConfigDict, Field, field_validator, model_validator

from app.categories import normalize_category, reconcile_category, validate_category_age
from app.models import (
    BudgetCategory,
    Delegate,
    EventSettings,
    ExpenseVoucher,
    FundEntry,
    PreRegistration,
    User,
    compute_age_category,
)

RoleType = Literal["delegate", "pastor", "driver", "guardian", "working committee"]
PreRegStatusType = Literal["pending", "approved", "rejected"]
RegistrationType = Literal["onsite", "pre_registration"]

VALID_ROLES: tuple[str, ...] = (
    "delegate",
    "pastor",
    "driver",
    "guardian",
    "working committee",
)
VALID_STATUSES: tuple[str, ...] = ("pending", "approved", "rejected")
VALID_REGISTRATION_TYPES: tuple[str, ...] = ("onsite", "pre_registration")


def _ensure_utc(dt: datetime | None) -> datetime:
    if dt is None:
        return datetime.now(timezone.utc)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def normalize_role(value: str | None) -> str:
    """Normalize and validate role values."""
    if value is None or not str(value).strip():
        return "delegate"
    cleaned = " ".join(str(value).strip().lower().split())
    if cleaned not in VALID_ROLES:
        raise ValueError(f"Invalid role '{value}'. Must be one of: {', '.join(VALID_ROLES)}")
    return cleaned


def normalize_status(value: str | None) -> str:
    """Normalize and validate pre-registration status."""
    if value is None or not str(value).strip():
        return "pending"
    cleaned = str(value).strip().lower()
    if cleaned not in VALID_STATUSES:
        raise ValueError(f"Invalid status '{value}'. Must be one of: {', '.join(VALID_STATUSES)}")
    return cleaned


def normalize_registration_type(value: str | None) -> str:
    """Normalize and validate delegate registration type."""
    if value is None or not str(value).strip():
        return "onsite"
    cleaned = str(value).strip().lower().replace("-", "_").replace(" ", "_")
    if cleaned in ("prereg", "pre_reg", "preregistration", "pre_registration"):
        return "pre_registration"
    if cleaned in ("onsite", "on_site", "walkin", "walk_in"):
        return "onsite"
    raise ValueError(
        f"Invalid registration_type '{value}'. Must be one of: {', '.join(VALID_REGISTRATION_TYPES)}"
    )


def normalize_optional_str(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    return stripped if stripped else None


def normalize_suffix(value: str | None) -> str:
    if value is None:
        return ""
    return value.strip()


# ---------------------------------------------------------------------------
# Health & Auth
# ---------------------------------------------------------------------------


class HealthOut(BaseModel):
    status: str
    database: str


class EventSettingsOut(BaseModel):
    id: int
    event_name: str
    event_tagline: str
    pre_reg_fee: float
    onsite_fee: float
    church_contribution_fee: float
    updated_at: datetime


class EventSettingsUpdate(BaseModel):
    event_name: str | None = Field(default=None, min_length=1, max_length=150)
    event_tagline: str | None = Field(default=None, max_length=255)
    pre_reg_fee: float | None = Field(default=None, ge=0)
    onsite_fee: float | None = Field(default=None, ge=0)
    church_contribution_fee: float | None = Field(default=None, ge=0)

    @field_validator("event_name")
    @classmethod
    def strip_event_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("event_name cannot be blank.")
        return cleaned

    @field_validator("event_tagline")
    @classmethod
    def strip_event_tagline(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return v.strip()


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str
    is_admin: bool = False
    is_active: bool = True
    can_view_finance: bool = True
    can_toggle_food: bool = False
    has_completed_tutorial: bool = False
    role_label: str | None = None
    created_at: datetime | None = None


class OfficerOut(UserOut):
    updated_at: datetime | None = None


def _normalize_username_input(value: object) -> object:
    if not isinstance(value, str):
        return value
    cleaned = value.strip().lower()
    if any(ch.isspace() for ch in cleaned):
        raise ValueError("Username or email cannot contain spaces.")
    return cleaned


class OfficerCreate(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    email: str = Field(
        min_length=2,
        max_length=255,
        validation_alias=AliasChoices("email", "username"),
    )
    password: str = Field(min_length=10, max_length=128)
    role_label: str | None = Field(default=None, max_length=80)
    is_admin: bool = False
    is_active: bool = True
    can_view_finance: bool = True
    can_toggle_food: bool = False

    @field_validator("name", mode="before")
    @classmethod
    def strip_name(cls, v: object) -> object:
        if not isinstance(v, str):
            return v
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Name cannot be blank.")
        return cleaned

    @field_validator("email", mode="before")
    @classmethod
    def clean_email(cls, v: object) -> object:
        return _normalize_username_input(v)

    @field_validator("password")
    @classmethod
    def validate_password_not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Password cannot be blank.")
        return v

    @field_validator("role_label", mode="before")
    @classmethod
    def clean_role_label(cls, v: object) -> object:
        if isinstance(v, str):
            return normalize_optional_str(v)
        return v


class OfficerUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=150)
    email: str | None = Field(
        default=None,
        min_length=2,
        max_length=255,
        validation_alias=AliasChoices("email", "username"),
    )
    role_label: str | None = Field(default=None, max_length=80)
    is_admin: bool | None = None
    is_active: bool | None = None
    can_view_finance: bool | None = None
    can_toggle_food: bool | None = None

    @field_validator("name", mode="before")
    @classmethod
    def strip_name(cls, v: object) -> object:
        if v is None or not isinstance(v, str):
            return v
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Name cannot be blank.")
        return cleaned

    @field_validator("email", mode="before")
    @classmethod
    def clean_email(cls, v: object) -> object:
        if v is None:
            return None
        return _normalize_username_input(v)

    @field_validator("role_label", mode="before")
    @classmethod
    def clean_role_label(cls, v: object) -> object:
        if isinstance(v, str):
            return normalize_optional_str(v)
        return v

    @model_validator(mode="after")
    def reject_explicit_nulls(self) -> "OfficerUpdate":
        for field_name in ("name", "email", "is_admin", "is_active"):
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null.")
        return self


class OfficerPasswordReset(BaseModel):
    password: str = Field(min_length=10, max_length=128)

    @field_validator("password")
    @classmethod
    def validate_password_not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Password cannot be blank.")
        return v


class LoginRequest(BaseModel):
    email: str = Field(min_length=1, max_length=255)
    password: str = Field(min_length=1)


class RegisterRequest(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    email: str = Field(min_length=1, max_length=255)
    password: str = Field(min_length=10, max_length=128)

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Name cannot be empty.")
        return cleaned


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---------------------------------------------------------------------------
# Public Organization Schemas
# ---------------------------------------------------------------------------


class PublicZoneOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    zone_name: str


class PublicCircuitOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    circuit_name: str
    zone_id: int


class PublicChurchOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    church_name: str
    circuit_id: int


# ---------------------------------------------------------------------------
# Admin Organization Schemas
# ---------------------------------------------------------------------------


class ZoneCreate(BaseModel):
    zone_name: str = Field(min_length=1, max_length=150)

    @field_validator("zone_name")
    @classmethod
    def strip_zone_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("zone_name cannot be empty.")
        return cleaned


class ZoneUpdate(ZoneCreate):
    pass


class ZoneOut(BaseModel):
    id: int
    zone_name: str
    circuits_count: int
    delegates_count: int


class CircuitCreate(BaseModel):
    circuit_name: str = Field(min_length=1, max_length=150)
    zone_id: int

    @field_validator("circuit_name")
    @classmethod
    def strip_circuit_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("circuit_name cannot be empty.")
        return cleaned


class CircuitUpdate(CircuitCreate):
    pass


class CircuitOut(BaseModel):
    id: int
    circuit_name: str
    zone_id: int
    zone_name: str
    churches_count: int
    delegates_count: int


class ChurchCreate(BaseModel):
    church_name: str = Field(min_length=1, max_length=200)
    circuit_id: int

    @field_validator("church_name")
    @classmethod
    def strip_church_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("church_name cannot be empty.")
        return cleaned


class ChurchUpdate(ChurchCreate):
    pass


class ChurchContributionUpdate(BaseModel):
    contribution_paid: bool
    contribution_amount: float | None = Field(default=None, ge=0)
    receipt_number: str | None = Field(
        default=None,
        max_length=120,
        validation_alias=AliasChoices("receipt_number", "contribution_receipt_number"),
    )
    contribution_notes: str | None = Field(default=None, max_length=500)

    @field_validator("receipt_number", "contribution_notes")
    @classmethod
    def strip_notes(cls, v: str | None) -> str | None:
        return normalize_optional_str(v)


class ChurchOut(BaseModel):
    id: int
    church_name: str
    circuit_id: int
    circuit_name: str
    zone_id: int
    zone_name: str
    delegates_count: int
    contribution_paid: bool = False
    contribution_amount: float | None = None
    contribution_paid_at: datetime | None = None
    contribution_notes: str | None = None
    contribution_receipt_number: str | None = None


# ---------------------------------------------------------------------------
# Delegate Schemas
# ---------------------------------------------------------------------------


class DelegateBase(BaseModel):
    last_name: str = Field(min_length=1, max_length=120)
    first_name: str = Field(min_length=1, max_length=120)
    middle_name: str | None = Field(default=None, max_length=120)
    suffix: str = Field(default="", max_length=30)
    nickname: str | None = Field(default=None, max_length=120)
    age: int | None = Field(default=None, ge=0, le=120)
    role: RoleType = "delegate"
    is_pk: bool = False
    category: str | None = None
    concerns: str | None = "NA"
    registration_type: RegistrationType = "onsite"
    amount_paid: float | None = Field(default=None, ge=0)
    include_food: bool = True

    @field_validator("category", mode="before")
    @classmethod
    def clean_category(cls, v: str | None) -> str | None:
        return normalize_category(v)

    @model_validator(mode="after")
    def check_category(self) -> "DelegateBase":
        validate_category_age(self.category, self.age)
        self.category, self.is_pk = reconcile_category(self.category, self.is_pk)
        return self

    @field_validator("last_name", "first_name")
    @classmethod
    def strip_required_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Name field cannot be blank.")
        return cleaned

    @field_validator("middle_name", "nickname")
    @classmethod
    def strip_optional_fields(cls, v: str | None) -> str | None:
        return normalize_optional_str(v)

    @field_validator("suffix", mode="before")
    @classmethod
    def clean_suffix(cls, v: str | None) -> str:
        return normalize_suffix(v)

    @field_validator("role", mode="before")
    @classmethod
    def clean_role(cls, v: str | None) -> str:
        return normalize_role(v)

    @field_validator("concerns", mode="before")
    @classmethod
    def clean_concerns(cls, v: str | None) -> str:
        if v is None or not str(v).strip():
            return "NA"
        return str(v).strip()

    @field_validator("registration_type", mode="before")
    @classmethod
    def clean_registration_type(cls, v: str | None) -> str:
        return normalize_registration_type(v)


class DelegateCreate(DelegateBase):
    zone_id: int
    circuit_id: int
    church_id: int
    fee_note: str | None = Field(default=None, max_length=255)

    @field_validator("fee_note")
    @classmethod
    def strip_fee_note(cls, v: str | None) -> str | None:
        return normalize_optional_str(v)


class DelegateBatchItem(DelegateBase):
    fee_note: str | None = Field(default=None, max_length=255)

    @field_validator("fee_note")
    @classmethod
    def strip_fee_note(cls, v: str | None) -> str | None:
        return normalize_optional_str(v)


class DelegateBatchCreate(BaseModel):
    zone_id: int
    circuit_id: int
    church_id: int
    delegates: list[DelegateBatchItem] = Field(min_length=1)


class DelegateUpdate(BaseModel):
    last_name: str | None = Field(default=None, min_length=1, max_length=120)
    first_name: str | None = Field(default=None, min_length=1, max_length=120)
    middle_name: str | None = Field(default=None, max_length=120)
    suffix: str | None = Field(default=None, max_length=30)
    nickname: str | None = Field(default=None, max_length=120)
    age: int | None = Field(default=None, ge=0, le=120)
    role: RoleType | None = None
    is_pk: bool | None = None
    category: str | None = None
    concerns: str | None = None
    registration_type: RegistrationType | None = None
    amount_paid: float | None = Field(default=None, ge=0)
    fee_note: str | None = Field(default=None, max_length=255)
    include_food: bool | None = None
    zone_id: int | None = None
    circuit_id: int | None = None
    church_id: int | None = None

    @field_validator("last_name", "first_name")
    @classmethod
    def strip_names(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Name field cannot be blank.")
        return cleaned

    @field_validator("middle_name", "nickname", "fee_note")
    @classmethod
    def strip_optional(cls, v: str | None) -> str | None:
        return normalize_optional_str(v)

    @field_validator("suffix", mode="before")
    @classmethod
    def clean_suffix(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return v.strip()

    @field_validator("role", mode="before")
    @classmethod
    def clean_role(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return normalize_role(v)

    @field_validator("category", mode="before")
    @classmethod
    def clean_category(cls, v: str | None) -> str | None:
        return normalize_category(v)

    @field_validator("registration_type", mode="before")
    @classmethod
    def clean_registration_type(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return normalize_registration_type(v)

    @model_validator(mode="after")
    def reject_explicit_nulls(self) -> "DelegateUpdate":
        non_nullable = (
            "last_name",
            "first_name",
            "suffix",
            "role",
            "is_pk",
            "registration_type",
            "include_food",
            "zone_id",
            "circuit_id",
            "church_id",
        )
        for field_name in non_nullable:
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null.")
        return self


class DelegateOut(BaseModel):
    id: int
    last_name: str
    first_name: str
    middle_name: str | None
    suffix: str
    nickname: str | None
    age: int | None
    age_category: str
    role: str
    is_pk: bool
    category: str | None = None
    concerns: str | None
    registration_type: str
    amount_paid: float | None
    fee_note: str | None = None
    include_food: bool = True
    zone_id: int
    zone_name: str
    circuit_id: int
    circuit_name: str
    church_id: int
    church_name: str
    created_at: datetime


class DelegateListSummary(BaseModel):
    """Counts over every delegate matching the current filters (not just the current page)."""

    pastors: int = 0
    pk: int = 0
    no_fee: int = 0
    food_included: int = 0
    food_excluded: int = 0


class DelegateListResponse(BaseModel):
    items: list[DelegateOut]
    total: int
    page: int
    page_size: int
    summary: DelegateListSummary = DelegateListSummary()


class DelegateBatchResponse(BaseModel):
    created: list[DelegateOut]
    count: int


class BulkIdsRequest(BaseModel):
    ids: list[int] = Field(min_length=1)


class BulkDeleteResponse(BaseModel):
    deleted: int


# ---------------------------------------------------------------------------
# Pre-Registration Schemas
# ---------------------------------------------------------------------------


class PreRegistrationCreate(DelegateCreate):
    fee_note: None = Field(default=None, exclude=True)
    contact_number: str | None = Field(default=None, max_length=50)
    amount_paid: float | None = Field(default=None, ge=0)
    reference_number: str | None = Field(default=None, max_length=120)
    status: PreRegStatusType = "pending"

    @field_validator("contact_number", "reference_number")
    @classmethod
    def strip_contact(cls, v: str | None) -> str | None:
        return normalize_optional_str(v)

    @field_validator("status", mode="before")
    @classmethod
    def clean_status(cls, v: str | None) -> str:
        return normalize_status(v)


class PreRegistrationUpdate(DelegateUpdate):
    fee_note: None = Field(default=None, exclude=True)
    contact_number: str | None = Field(default=None, max_length=50)
    amount_paid: float | None = Field(default=None, ge=0)
    reference_number: str | None = Field(default=None, max_length=120)
    status: PreRegStatusType | None = None

    @field_validator("contact_number", "reference_number")
    @classmethod
    def strip_contact(cls, v: str | None) -> str | None:
        return normalize_optional_str(v)

    @field_validator("status", mode="before")
    @classmethod
    def clean_status(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return normalize_status(v)

    @model_validator(mode="after")
    def reject_explicit_null_status(self) -> "PreRegistrationUpdate":
        if "status" in self.model_fields_set and self.status is None:
            raise ValueError("status cannot be null.")
        return self


class PreRegistrationOut(BaseModel):
    id: int
    last_name: str
    first_name: str
    middle_name: str | None
    suffix: str
    nickname: str | None
    age: int | None
    age_category: str
    role: str
    is_pk: bool
    category: str | None = None
    concerns: str | None
    contact_number: str | None
    amount_paid: float | None
    reference_number: str | None
    proof_of_payment_url: str | None
    status: str
    submission_date: datetime
    zone_id: int
    zone_name: str
    circuit_id: int
    circuit_name: str
    church_id: int
    church_name: str
    created_at: datetime


class PreRegistrationListResponse(BaseModel):
    items: list[PreRegistrationOut]
    total: int
    page: int
    page_size: int


class PreRegistrationApproveResponse(BaseModel):
    pre_registration: PreRegistrationOut
    delegate: DelegateOut


class CsvImportResponse(BaseModel):
    imported: int
    skipped: int
    failed: int
    errors: list[str]


# ---------------------------------------------------------------------------
# Analytics Schemas
# ---------------------------------------------------------------------------


class ZoneCountItem(BaseModel):
    zone_id: int
    zone_name: str
    count: int
    onsite_count: int = 0
    prereg_approved_count: int = 0
    prereg_pending_count: int = 0
    combined_total: int = 0
    pastors_count: int = 0
    total_amount: float = 0.0


class RoleCountItem(BaseModel):
    role: str
    count: int


class AgeCategoryCountItem(BaseModel):
    category: str
    count: int


class TopChurchItem(BaseModel):
    church_name: str
    count: int


class AnalyticsOverviewOut(BaseModel):
    total_delegates: int
    total_pre_registrations: int
    pending_pre_registrations: int
    total_churches: int
    total_pk: int
    total_pastors: int
    pending_pastors: int
    combined_total_delegates: int
    onsite_delegates_count: int
    prereg_approved_count: int
    food_included_count: int = 0
    no_fee_count: int = 0
    food_excluded_count: int = 0
    onsite_amount_total: float
    prereg_approved_amount_total: float
    prereg_pending_amount_total: float
    confirmed_amount_total: float
    registration_amount_total: float
    churches_paid_count: int
    church_contributions_total: float
    other_funds_total: float = 0.0
    grand_total_amount: float
    settings: EventSettingsOut
    zones: list[ZoneCountItem]
    roles: list[RoleCountItem]
    age_categories: list[AgeCategoryCountItem]
    top_church: TopChurchItem | None


class ZoneChartOut(BaseModel):
    total: int
    role: str | None
    items: list[ZoneCountItem]


class AgeCountItem(BaseModel):
    age: int
    count: int


class AgeChartOut(BaseModel):
    items: list[AgeCountItem]


# ---------------------------------------------------------------------------
# Expenses, Budget Categories, Vouchers & Cash Flow Schemas
# ---------------------------------------------------------------------------


def clean_receipt_numbers(value: object) -> list[str]:
    """Parse JSON-encoded or list receipt numbers into a clean list of non-empty strings."""
    if value is None:
        return []
    raw_items: object = value
    if isinstance(value, str):
        stripped = value.strip()
        if not stripped:
            return []
        try:
            parsed = json.loads(stripped)
            raw_items = parsed if isinstance(parsed, list) else [stripped]
        except json.JSONDecodeError:
            raw_items = [part for part in stripped.split(",")]
    if not isinstance(raw_items, (list, tuple)):
        raw_items = [raw_items]
    cleaned: list[str] = []
    for item in raw_items:
        text = str(item).strip()
        if text:
            cleaned.append(text)
    return cleaned


class BudgetCategoryUpdate(BaseModel):
    allocated_amount: float = Field(ge=0)


class BudgetCategoryOut(BaseModel):
    id: int
    name: str
    allocated_amount: float
    spent_amount: float
    remaining_amount: float
    sort_order: int
    updated_at: datetime


class WorkingCommitteeMemberOut(BaseModel):
    id: int
    full_name: str
    nickname: str | None = None
    church_name: str
    zone_name: str


class ExpenseVoucherCreate(BaseModel):
    voucher_date: datetime | None = None
    expense_type: str = Field(min_length=1, max_length=100)
    receipt_numbers: list[str] = Field(default_factory=list)
    prepared_by_delegate_id: int
    approved_by_delegate_id: int
    received_by: str = Field(min_length=1, max_length=255)
    remarks: str | None = Field(default=None, max_length=2000)
    amount: float = Field(ge=0)
    change_returned: float = Field(default=0.0, ge=0)

    @field_validator("expense_type", "received_by")
    @classmethod
    def strip_required_text(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("remarks")
    @classmethod
    def strip_remarks(cls, v: str | None) -> str | None:
        return normalize_optional_str(v)

    @field_validator("receipt_numbers", mode="before")
    @classmethod
    def clean_receipts(cls, v: object) -> list[str]:
        return clean_receipt_numbers(v)

    @model_validator(mode="after")
    def validate_sukli_not_exceeding_amount(self) -> "ExpenseVoucherCreate":
        if self.change_returned > self.amount:
            raise ValueError("Change returned (sukli) cannot exceed amount released.")
        return self


class ExpenseVoucherUpdate(BaseModel):
    voucher_date: datetime | None = None
    expense_type: str | None = Field(default=None, min_length=1, max_length=100)
    receipt_numbers: list[str] | None = None
    prepared_by_delegate_id: int | None = None
    approved_by_delegate_id: int | None = None
    received_by: str | None = Field(default=None, min_length=1, max_length=255)
    remarks: str | None = Field(default=None, max_length=2000)
    amount: float | None = Field(default=None, ge=0)
    change_returned: float | None = Field(default=None, ge=0)

    @field_validator("expense_type", "received_by")
    @classmethod
    def strip_optional_required_text(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("remarks")
    @classmethod
    def strip_remarks(cls, v: str | None) -> str | None:
        return normalize_optional_str(v)

    @field_validator("receipt_numbers", mode="before")
    @classmethod
    def clean_receipts(cls, v: object) -> list[str] | None:
        if v is None:
            return None
        return clean_receipt_numbers(v)

    @model_validator(mode="after")
    def validate_sukli_if_both_provided(self) -> "ExpenseVoucherUpdate":
        if self.amount is not None and self.change_returned is not None:
            if self.change_returned > self.amount:
                raise ValueError("Change returned (sukli) cannot exceed amount released.")
        return self


class ExpenseVoucherSukliUpdate(BaseModel):
    change_returned: float = Field(ge=0)


class ExpenseVoucherOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    voucher_number: str
    voucher_date: datetime
    expense_type: str
    receipt_numbers: list[str]
    prepared_by_delegate_id: int | None = None
    prepared_by: str
    approved_by_delegate_id: int | None = None
    approved_by: str
    received_by: str
    remarks: str | None = None
    amount: float
    change_returned: float
    net_amount: float
    created_at: datetime
    updated_at: datetime

    @field_validator("receipt_numbers", mode="before")
    @classmethod
    def parse_receipt_numbers(cls, v: object) -> list[str]:
        return clean_receipt_numbers(v)


class CashFlowSummaryOut(BaseModel):
    onsite_amount_total: float
    prereg_approved_amount_total: float
    prereg_pending_amount_total: float
    confirmed_registrations_total: float
    registration_amount_total: float
    church_contributions_total: float
    other_funds_total: float = 0.0
    total_cash_in: float
    confirmed_cash_in: float
    total_gross_released: float
    total_change_returned: float
    total_net_expenses: float
    ending_cash_balance: float
    confirmed_ending_cash_balance: float
    total_budget_allocated: float
    vouchers_count: int
    categories: list[BudgetCategoryOut]


class FundEntryCreate(BaseModel):
    category: str = Field(min_length=1, max_length=80)
    amount: float = Field(gt=0)
    entry_date: datetime | None = None
    reference_number: str | None = Field(default=None, max_length=120)
    recorded_by: str = Field(min_length=1, max_length=150)
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("category", "recorded_by")
    @classmethod
    def strip_required(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("reference_number", "notes")
    @classmethod
    def strip_optional(cls, v: str | None) -> str | None:
        return normalize_optional_str(v)


class FundEntryUpdate(BaseModel):
    category: str | None = Field(default=None, min_length=1, max_length=80)
    amount: float | None = Field(default=None, gt=0)
    entry_date: datetime | None = None
    reference_number: str | None = Field(default=None, max_length=120)
    recorded_by: str | None = Field(default=None, min_length=1, max_length=150)
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("category", "recorded_by")
    @classmethod
    def strip_required(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("reference_number", "notes")
    @classmethod
    def strip_optional(cls, v: str | None) -> str | None:
        return normalize_optional_str(v)


class FundEntryOut(BaseModel):
    id: int
    category: str
    amount: float
    entry_date: datetime
    reference_number: str | None
    recorded_by: str
    notes: str | None
    created_at: datetime
    updated_at: datetime


def fund_entry_to_out(entry: FundEntry) -> FundEntryOut:
    return FundEntryOut(
        id=entry.id,
        category=entry.category,
        amount=round(float(entry.amount or 0.0), 2),
        entry_date=_ensure_utc(entry.entry_date),
        reference_number=entry.reference_number,
        recorded_by=entry.recorded_by,
        notes=entry.notes,
        created_at=_ensure_utc(entry.created_at),
        updated_at=_ensure_utc(entry.updated_at),
    )


# ---------------------------------------------------------------------------
# ORM -> Schema Serializers
# ---------------------------------------------------------------------------


def user_to_out(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        name=user.name,
        email=user.email,
        is_admin=bool(user.is_admin),
        is_active=bool(user.is_active),
        can_view_finance=bool(user.is_admin or getattr(user, "can_view_finance", True)),
        can_toggle_food=bool(user.is_admin or getattr(user, "can_toggle_food", False)),
        has_completed_tutorial=bool(getattr(user, "has_completed_tutorial", False)),
        role_label=user.role_label,
        created_at=_ensure_utc(user.created_at) if user.created_at is not None else None,
    )


def officer_to_out(user: User) -> OfficerOut:
    return OfficerOut(
        id=user.id,
        name=user.name,
        email=user.email,
        is_admin=bool(user.is_admin),
        is_active=bool(user.is_active),
        can_view_finance=bool(user.is_admin or getattr(user, "can_view_finance", True)),
        can_toggle_food=bool(user.is_admin or getattr(user, "can_toggle_food", False)),
        has_completed_tutorial=bool(getattr(user, "has_completed_tutorial", False)),
        role_label=user.role_label,
        created_at=_ensure_utc(user.created_at) if user.created_at is not None else None,
        updated_at=_ensure_utc(user.updated_at) if user.updated_at is not None else None,
    )


def settings_to_out(event_settings: EventSettings) -> EventSettingsOut:
    return EventSettingsOut(
        id=event_settings.id,
        event_name=event_settings.event_name,
        event_tagline=event_settings.event_tagline,
        pre_reg_fee=float(event_settings.pre_reg_fee),
        onsite_fee=float(event_settings.onsite_fee),
        church_contribution_fee=float(event_settings.church_contribution_fee),
        updated_at=_ensure_utc(event_settings.updated_at),
    )


def delegate_to_out(delegate: Delegate) -> DelegateOut:
    return DelegateOut(
        id=delegate.id,
        last_name=delegate.last_name,
        first_name=delegate.first_name,
        middle_name=delegate.middle_name,
        suffix=delegate.suffix or "",
        nickname=delegate.nickname,
        age=delegate.age,
        age_category=compute_age_category(delegate.age),
        role=delegate.role,
        is_pk=bool(delegate.is_pk),
        category=delegate.category,
        concerns=delegate.concerns,
        registration_type=delegate.registration_type or "onsite",
        amount_paid=delegate.amount_paid,
        fee_note=delegate.fee_note,
        include_food=bool(getattr(delegate, "include_food", True)),
        zone_id=delegate.zone_id,
        zone_name=delegate.zone.zone_name if delegate.zone else "",
        circuit_id=delegate.circuit_id,
        circuit_name=delegate.circuit.circuit_name if delegate.circuit else "",
        church_id=delegate.church_id,
        church_name=delegate.church.church_name if delegate.church else "",
        created_at=_ensure_utc(delegate.created_at),
    )


def prereg_to_out(prereg: PreRegistration) -> PreRegistrationOut:
    return PreRegistrationOut(
        id=prereg.id,
        last_name=prereg.last_name,
        first_name=prereg.first_name,
        middle_name=prereg.middle_name,
        suffix=prereg.suffix or "",
        nickname=prereg.nickname,
        age=prereg.age,
        age_category=compute_age_category(prereg.age),
        role=prereg.role,
        is_pk=bool(prereg.is_pk),
        category=prereg.category,
        concerns=prereg.concerns,
        contact_number=prereg.contact_number,
        amount_paid=prereg.amount_paid,
        reference_number=prereg.reference_number,
        proof_of_payment_url=prereg.proof_of_payment_url,
        status=prereg.status,
        submission_date=_ensure_utc(prereg.submission_date),
        zone_id=prereg.zone_id,
        zone_name=prereg.zone.zone_name if prereg.zone else "",
        circuit_id=prereg.circuit_id,
        circuit_name=prereg.circuit.circuit_name if prereg.circuit else "",
        church_id=prereg.church_id,
        church_name=prereg.church.church_name if prereg.church else "",
        created_at=_ensure_utc(prereg.created_at),
    )


def voucher_to_out(voucher: ExpenseVoucher) -> ExpenseVoucherOut:
    return ExpenseVoucherOut(
        id=voucher.id,
        voucher_number=voucher.voucher_number,
        voucher_date=_ensure_utc(voucher.voucher_date),
        expense_type=voucher.expense_type,
        receipt_numbers=clean_receipt_numbers(voucher.receipt_numbers),
        prepared_by_delegate_id=voucher.prepared_by_delegate_id,
        prepared_by=voucher.prepared_by,
        approved_by_delegate_id=voucher.approved_by_delegate_id,
        approved_by=voucher.approved_by,
        received_by=voucher.received_by,
        remarks=voucher.remarks,
        amount=round(float(voucher.amount or 0.0), 2),
        change_returned=round(float(voucher.change_returned or 0.0), 2),
        net_amount=voucher.net_amount,
        created_at=_ensure_utc(voucher.created_at),
        updated_at=_ensure_utc(voucher.updated_at),
    )


def budget_category_to_out(
    category: BudgetCategory,
    spent_amount: float = 0.0,
) -> BudgetCategoryOut:
    allocated = round(float(category.allocated_amount or 0.0), 2)
    spent = round(float(spent_amount or 0.0), 2)
    return BudgetCategoryOut(
        id=category.id,
        name=category.name,
        allocated_amount=allocated,
        spent_amount=spent,
        remaining_amount=round(allocated - spent, 2),
        sort_order=int(category.sort_order or 0),
        updated_at=_ensure_utc(category.updated_at),
    )
