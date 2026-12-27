"""SQLAlchemy ORM models for ZoneID (NEMD District Registration System)."""

from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    event,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.fees import is_fee_exempt


def utcnow() -> datetime:
    """Return current timezone-aware UTC datetime."""
    return datetime.now(timezone.utc)


def compute_age_category(age: int | None) -> str:
    """Compute standardized age category according to API_CONTRACT.md."""
    if age is None:
        return "Unknown"
    if age < 12:
        return "Children"
    if age < 18:
        return "Young Teens"
    if age <= 30:
        return "Young People"
    return "Adults"


class EventSettings(Base):
    """Dynamic convention/event settings (fees, title, tagline) for multi-year reuse."""

    __tablename__ = "event_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    event_name: Mapped[str] = mapped_column(String(150), default="SIDLAK 2026", nullable=False)
    event_tagline: Mapped[str] = mapped_column(
        String(255),
        default="Radiating Christ's Light in Every Season",
        nullable=False,
    )
    pre_reg_fee: Mapped[float] = mapped_column(Float, default=720.0, nullable=False)
    onsite_fee: Mapped[float] = mapped_column(Float, default=750.0, nullable=False)
    church_contribution_fee: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


class User(Base):
    """Admin/staff user account."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    can_view_finance: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    can_toggle_food: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    has_completed_tutorial: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    role_label: Mapped[str | None] = mapped_column(String(80), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


class Zone(Base):
    """NEMD geographic zone (e.g., Zone 1 - Zone 4)."""

    __tablename__ = "zones"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    zone_name: Mapped[str] = mapped_column(String(150), unique=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    circuits: Mapped[list["Circuit"]] = relationship(
        "Circuit",
        back_populates="zone",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    delegates: Mapped[list["Delegate"]] = relationship(
        "Delegate", back_populates="zone", passive_deletes=True
    )
    pre_registrations: Mapped[list["PreRegistration"]] = relationship(
        "PreRegistration", back_populates="zone", passive_deletes=True
    )


class Circuit(Base):
    """Circuit or Cluster belonging to a Zone."""

    __tablename__ = "circuits"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    circuit_name: Mapped[str] = mapped_column(String(150), nullable=False)
    zone_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("zones.id", ondelete="CASCADE"), index=True, nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    zone: Mapped["Zone"] = relationship("Zone", back_populates="circuits")
    churches: Mapped[list["Church"]] = relationship(
        "Church",
        back_populates="circuit",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    delegates: Mapped[list["Delegate"]] = relationship(
        "Delegate", back_populates="circuit", passive_deletes=True
    )
    pre_registrations: Mapped[list["PreRegistration"]] = relationship(
        "PreRegistration", back_populates="circuit", passive_deletes=True
    )


class Church(Base):
    """Local Alliance church belonging to a Circuit."""

    __tablename__ = "churches"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    church_name: Mapped[str] = mapped_column(String(200), nullable=False)
    circuit_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("circuits.id", ondelete="CASCADE"), index=True, nullable=False
    )
    contribution_paid: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    contribution_amount: Mapped[float | None] = mapped_column(Float, nullable=True)
    contribution_paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    contribution_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    contribution_receipt_number: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    circuit: Mapped["Circuit"] = relationship("Circuit", back_populates="churches")
    delegates: Mapped[list["Delegate"]] = relationship(
        "Delegate", back_populates="church", passive_deletes=True
    )
    pre_registrations: Mapped[list["PreRegistration"]] = relationship(
        "PreRegistration", back_populates="church", passive_deletes=True
    )


class Delegate(Base):
    """Confirmed on-site or approved delegate registration."""

    __tablename__ = "delegates"
    __table_args__ = (
        UniqueConstraint(
            "last_name",
            "first_name",
            "suffix",
            "church_id",
            name="uq_delegate_identity_church",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    last_name: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    first_name: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    middle_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    suffix: Mapped[str] = mapped_column(String(30), default="", nullable=False)
    nickname: Mapped[str | None] = mapped_column(String(120), nullable=True)
    age: Mapped[int | None] = mapped_column(Integer, nullable=True)
    role: Mapped[str] = mapped_column(String(50), default="delegate", index=True, nullable=False)
    is_pk: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    category: Mapped[str | None] = mapped_column(String(30), nullable=True, index=True)
    concerns: Mapped[str | None] = mapped_column(Text, default="NA", nullable=True)
    registration_type: Mapped[str] = mapped_column(String(30), default="onsite", index=True, nullable=False)
    amount_paid: Mapped[float | None] = mapped_column(Float, nullable=True)
    fee_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    include_food: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    zone_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("zones.id", ondelete="RESTRICT"), index=True, nullable=False
    )
    circuit_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("circuits.id", ondelete="RESTRICT"), index=True, nullable=False
    )
    church_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("churches.id", ondelete="RESTRICT"), index=True, nullable=False
    )

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    zone: Mapped["Zone"] = relationship("Zone", back_populates="delegates")
    circuit: Mapped["Circuit"] = relationship("Circuit", back_populates="delegates")
    church: Mapped["Church"] = relationship("Church", back_populates="delegates")

    @property
    def age_category(self) -> str:
        return compute_age_category(self.age)

    @property
    def full_name(self) -> str:
        parts = [self.first_name]
        if self.middle_name:
            parts.append(self.middle_name)
        parts.append(self.last_name)
        if self.suffix:
            parts.append(self.suffix)
        return " ".join(p.strip() for p in parts if p and p.strip())


class PreRegistration(Base):
    """Online/CSV pre-registration submission pending review or approved."""

    __tablename__ = "pre_registrations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    last_name: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    first_name: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    middle_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    suffix: Mapped[str] = mapped_column(String(30), default="", nullable=False)
    nickname: Mapped[str | None] = mapped_column(String(120), nullable=True)
    age: Mapped[int | None] = mapped_column(Integer, nullable=True)
    role: Mapped[str] = mapped_column(String(50), default="delegate", index=True, nullable=False)
    is_pk: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    category: Mapped[str | None] = mapped_column(String(30), nullable=True, index=True)
    concerns: Mapped[str | None] = mapped_column(Text, default="NA", nullable=True)

    contact_number: Mapped[str | None] = mapped_column(String(50), nullable=True)
    amount_paid: Mapped[float | None] = mapped_column(Float, nullable=True)
    reference_number: Mapped[str | None] = mapped_column(String(120), nullable=True)
    proof_of_payment: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True, nullable=False)
    submission_date: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )

    zone_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("zones.id", ondelete="RESTRICT"), index=True, nullable=False
    )
    circuit_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("circuits.id", ondelete="RESTRICT"), index=True, nullable=False
    )
    church_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("churches.id", ondelete="RESTRICT"), index=True, nullable=False
    )

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    zone: Mapped["Zone"] = relationship("Zone", back_populates="pre_registrations")
    circuit: Mapped["Circuit"] = relationship("Circuit", back_populates="pre_registrations")
    church: Mapped["Church"] = relationship("Church", back_populates="pre_registrations")

    @property
    def age_category(self) -> str:
        return compute_age_category(self.age)

    @property
    def proof_of_payment_url(self) -> str | None:
        if not self.proof_of_payment:
            return None
        if self.proof_of_payment.startswith(("http://", "https://", "/uploads/")):
            return self.proof_of_payment
        return f"/uploads/{self.proof_of_payment}"


class BudgetCategory(Base):
    """Editable convention budget category with seeded default allocations."""

    __tablename__ = "budget_categories"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(100), unique=True, index=True, nullable=False)
    allocated_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


class ExpenseVoucher(Base):
    """Convention expense disbursement voucher with receipt numbers and sukli tracking."""

    __tablename__ = "expense_vouchers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    voucher_number: Mapped[str] = mapped_column(String(30), unique=True, index=True, nullable=False)
    voucher_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    expense_type: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    receipt_numbers: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    prepared_by_delegate_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("delegates.id", ondelete="SET NULL"), nullable=True
    )
    prepared_by: Mapped[str] = mapped_column(String(255), nullable=False)
    approved_by_delegate_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("delegates.id", ondelete="SET NULL"), nullable=True
    )
    approved_by: Mapped[str] = mapped_column(String(255), nullable=False)
    received_by: Mapped[str] = mapped_column(String(255), nullable=False)
    remarks: Mapped[str | None] = mapped_column(Text, nullable=True)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    change_returned: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    created_by_user_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    @property
    def net_amount(self) -> float:
        return round(float(self.amount or 0.0) - float(self.change_returned or 0.0), 2)


class FundEntry(Base):
    """Additional convention fund/income entries (Tithes & Offering, Merchandise Income, etc.)."""

    __tablename__ = "fund_entries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    category: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    entry_date: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, index=True, nullable=False
    )
    reference_number: Mapped[str | None] = mapped_column(String(120), nullable=True)
    recorded_by: Mapped[str] = mapped_column(String(150), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


def _waive_exempt_fee(_mapper, _connection, target) -> None:
    if is_fee_exempt(target.role):
        target.amount_paid = 0.0


# One place for every write path: forms, public submissions, CSV import and approval.
for _model in (Delegate, PreRegistration):
    event.listen(_model, "before_insert", _waive_exempt_fee)
    event.listen(_model, "before_update", _waive_exempt_fee)
