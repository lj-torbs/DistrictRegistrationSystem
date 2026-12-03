"""Pydantic v2 request and response schemas strictly matching API_CONTRACT.md."""

from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.models import Delegate, EventSettings, PreRegistration, compute_age_category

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


class LoginRequest(BaseModel):
    email: str = Field(min_length=1, max_length=255)
    password: str = Field(min_length=1)


class RegisterRequest(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    email: str = Field(min_length=1, max_length=255)
    password: str = Field(min_length=6, max_length=128)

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
    contribution_notes: str | None = Field(default=None, max_length=500)

    @field_validator("contribution_notes")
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


# ---------------------------------------------------------------------------
# Delegate Schemas
# ---------------------------------------------------------------------------


class DelegateBase(BaseModel):
    last_name: str = Field(min_length=1, max_length=120)
    first_name: str = Field(min_length=1, max_length=120)
    middle_name: str | None = Field(default=None, max_length=120)
    suffix: str = Field(default="", max_length=30)
    nickname: str | None = Field(default=None, max_length=120)
    age: int = Field(ge=0, le=120)
    role: RoleType = "delegate"
    is_pk: bool = False
    concerns: str | None = "NA"
    registration_type: RegistrationType = "onsite"
    amount_paid: float | None = Field(default=None, ge=0)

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


class DelegateBatchItem(DelegateBase):
    pass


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
    concerns: str | None = None
    registration_type: RegistrationType | None = None
    amount_paid: float | None = Field(default=None, ge=0)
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

    @field_validator("middle_name", "nickname")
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

    @field_validator("registration_type", mode="before")
    @classmethod
    def clean_registration_type(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return normalize_registration_type(v)


class DelegateOut(BaseModel):
    id: int
    last_name: str
    first_name: str
    middle_name: str | None
    suffix: str
    nickname: str | None
    age: int
    age_category: str
    role: str
    is_pk: bool
    concerns: str | None
    registration_type: str
    amount_paid: float | None
    zone_id: int
    zone_name: str
    circuit_id: int
    circuit_name: str
    church_id: int
    church_name: str
    created_at: datetime


class DelegateListResponse(BaseModel):
    items: list[DelegateOut]
    total: int
    page: int
    page_size: int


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


class PreRegistrationOut(BaseModel):
    id: int
    last_name: str
    first_name: str
    middle_name: str | None
    suffix: str
    nickname: str | None
    age: int
    age_category: str
    role: str
    is_pk: bool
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
    onsite_amount_total: float
    prereg_approved_amount_total: float
    prereg_pending_amount_total: float
    confirmed_amount_total: float
    registration_amount_total: float
    churches_paid_count: int
    church_contributions_total: float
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
# ORM -> Schema Serializers
# ---------------------------------------------------------------------------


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
        concerns=delegate.concerns,
        registration_type=delegate.registration_type or "onsite",
        amount_paid=delegate.amount_paid,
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
