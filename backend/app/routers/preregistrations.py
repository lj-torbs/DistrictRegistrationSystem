"""Public & Admin Pre-Registration endpoints, CSV Import/Template, and Approve-to-Delegate."""

import csv
import io
import json
from pathlib import Path
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
import httpx
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.auth import get_current_user
from app.config import (
    ALLOWED_UPLOAD_EXTENSIONS,
    MAX_UPLOAD_SIZE_BYTES,
    SUPABASE_SERVICE_ROLE_KEY,
    SUPABASE_STORAGE_BUCKET,
    SUPABASE_URL,
    UPLOAD_DIR,
)
from app.categories import resolve_category
from app.database import get_db
from app.models import Church, Circuit, Delegate, PreRegistration, User, Zone, utcnow
from app.schemas import (
    CsvImportResponse,
    PreRegistrationApproveResponse,
    PreRegistrationCreate,
    PreRegistrationListResponse,
    PreRegistrationOut,
    PreRegistrationUpdate,
    delegate_to_out,
    normalize_optional_str,
    normalize_role,
    normalize_status,
    normalize_suffix,
    prereg_to_out,
)
from app.seed import get_or_create_event_settings
from app.utils import (
    assert_unique_delegate,
    format_delegate_full_name,
    parse_bool_flag,
    validate_org_hierarchy,
)

router = APIRouter(tags=["Pre-Registrations"])


def _prereg_query():
    return select(PreRegistration).options(
        joinedload(PreRegistration.zone),
        joinedload(PreRegistration.circuit),
        joinedload(PreRegistration.church),
    )


def _load_prereg_or_404(db: Session, prereg_id: int) -> PreRegistration:
    prereg = db.scalar(_prereg_query().where(PreRegistration.id == prereg_id))
    if prereg is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pre-registration not found.",
        )
    return prereg


_MAGIC_BYTES: dict[str, tuple[bytes, ...]] = {
    ".jpg": (b"\xff\xd8\xff",),
    ".jpeg": (b"\xff\xd8\xff",),
    ".png": (b"\x89PNG\r\n\x1a\n",),
    ".gif": (b"GIF87a", b"GIF89a"),
    ".webp": (b"RIFF",),
    ".pdf": (b"%PDF-",),
}


def _content_matches_extension(content: bytes, ext: str) -> bool:
    """Reject files whose real content does not match the declared extension."""
    signatures = _MAGIC_BYTES.get(ext)
    if signatures is None or not content.startswith(signatures):
        return False
    return ext != ".webp" or content[8:12] == b"WEBP"


async def _save_proof_upload(upload: UploadFile | None) -> str | None:
    """Validate and store proof-of-payment in Supabase Storage (when configured) or local UPLOAD_DIR."""
    if upload is None or not upload.filename:
        return None

    ext = Path(upload.filename).suffix.lower()
    if ext not in ALLOWED_UPLOAD_EXTENSIONS:
        allowed_str = ", ".join(sorted(ALLOWED_UPLOAD_EXTENSIONS))
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported proof of payment file type '{ext}'. Allowed: {allowed_str}",
        )

    max_mb = MAX_UPLOAD_SIZE_BYTES // (1024 * 1024)
    buf = bytearray()
    while True:
        chunk = await upload.read(1024 * 1024)
        if not chunk:
            break
        buf.extend(chunk)
        if len(buf) > MAX_UPLOAD_SIZE_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"Uploaded file exceeds maximum allowed size of {max_mb}MB.",
            )
    content = bytes(buf)
    if not content:
        return None
    if not _content_matches_extension(content, ext):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file content does not match its file type.",
        )

    safe_name = f"proof_{uuid.uuid4().hex}{ext}"

    # Persistent cloud upload via Supabase Storage when configured (Render/cloud mode)
    if SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY:
        upload_url = f"{SUPABASE_URL}/storage/v1/object/{SUPABASE_STORAGE_BUCKET}/{safe_name}"
        content_type = upload.content_type or "application/octet-stream"
        headers = {
            "Authorization": f"Bearer {SUPABASE_SERVICE_ROLE_KEY}",
            "apikey": SUPABASE_SERVICE_ROLE_KEY,
            "Content-Type": content_type,
            "x-upsert": "true",
        }
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.post(upload_url, content=content, headers=headers)
            if resp.status_code not in (200, 201):
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"Failed to upload payment proof to Supabase Storage ({resp.status_code}).",
                )
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Unable to reach payment proof storage. Please try again.",
            ) from exc

        return f"{SUPABASE_URL}/storage/v1/object/public/{SUPABASE_STORAGE_BUCKET}/{safe_name}"

    # Local filesystem fallback (Docker Desktop / local development)
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    dest = UPLOAD_DIR / safe_name
    dest.write_bytes(content)
    return safe_name


# ---------------------------------------------------------------------------
# Public Pre-Registration Submission (No Auth, multipart/form-data)
# ---------------------------------------------------------------------------


@router.post(
    "/api/public/pre-registrations",
    response_model=PreRegistrationOut,
    status_code=status.HTTP_201_CREATED,
)
async def public_create_pre_registration(
    first_name: str = Form(..., max_length=100),
    last_name: str = Form(..., max_length=100),
    middle_name: str | None = Form(default=None, max_length=100),
    suffix: str | None = Form(default="", max_length=20),
    nickname: str | None = Form(default=None, max_length=60),
    age: int = Form(...),
    role: str | None = Form(default="delegate", max_length=40),
    is_pk: str | None = Form(default="false", max_length=10),
    category: str | None = Form(default=None, max_length=40),
    concerns: str | None = Form(default="NA", max_length=500),
    contact_number: str | None = Form(default=None, max_length=30),
    amount_paid: str | None = Form(default=None, max_length=20),
    reference_number: str | None = Form(default=None, max_length=100),
    zone_id: int = Form(...),
    circuit_id: int = Form(...),
    church_id: int = Form(...),
    proof_of_payment: UploadFile | None = File(default=None),
    db: Session = Depends(get_db),
) -> PreRegistrationOut:
    cleaned_first = first_name.strip()
    cleaned_last = last_name.strip()
    if not cleaned_first or not cleaned_last:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="first_name and last_name are required.",
        )
    if age < 0 or age > 120:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="age must be between 0 and 120.",
        )

    try:
        norm_role = normalize_role(role)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    try:
        norm_category, norm_is_pk = resolve_category(
            category, age, parse_bool_flag(is_pk, default=False)
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    parsed_amount: float | None = None
    if amount_paid is not None and str(amount_paid).strip():
        try:
            parsed_amount = float(str(amount_paid).strip().replace(",", ""))
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="amount_paid must be a valid number.",
            ) from exc
        if parsed_amount < 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="amount_paid cannot be negative.",
            )

    cleaned_ref = normalize_optional_str(reference_number)
    if not cleaned_ref:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Reference Number / Bank Transaction # is required.",
        )

    validate_org_hierarchy(db, zone_id, circuit_id, church_id)
    saved_filename = await _save_proof_upload(proof_of_payment)
    event_settings = get_or_create_event_settings(db)
    resolved_amount = parsed_amount if parsed_amount is not None else float(event_settings.pre_reg_fee)

    prereg = PreRegistration(
        first_name=cleaned_first,
        last_name=cleaned_last,
        middle_name=normalize_optional_str(middle_name),
        suffix=normalize_suffix(suffix),
        nickname=normalize_optional_str(nickname),
        age=age,
        role=norm_role,
        is_pk=norm_is_pk,
        category=norm_category,
        concerns=(concerns.strip() if concerns and concerns.strip() else "NA"),
        contact_number=normalize_optional_str(contact_number),
        amount_paid=resolved_amount,
        reference_number=cleaned_ref,
        proof_of_payment=saved_filename,
        status="pending",
        submission_date=utcnow(),
        zone_id=zone_id,
        circuit_id=circuit_id,
        church_id=church_id,
    )
    db.add(prereg)
    db.commit()

    loaded = _load_prereg_or_404(db, prereg.id)
    return prereg_to_out(loaded)


@router.post(
    "/api/public/pre-registrations/batch",
    response_model=list[PreRegistrationOut],
    status_code=status.HTTP_201_CREATED,
)
async def public_create_pre_registration_batch(
    delegates_json: str = Form(...),
    contact_number: str | None = Form(default=None, max_length=30),
    amount_paid: str | None = Form(default=None, max_length=20),
    reference_number: str | None = Form(default=None, max_length=100),
    zone_id: int = Form(...),
    circuit_id: int = Form(...),
    church_id: int = Form(...),
    proof_of_payment: UploadFile | None = File(default=None),
    db: Session = Depends(get_db),
) -> list[PreRegistrationOut]:
    try:
        raw_items = json.loads(delegates_json)
    except (ValueError, TypeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid delegates payload.",
        ) from exc

    if not isinstance(raw_items, list) or len(raw_items) == 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please include at least one delegate in the group.",
        )
    if len(raw_items) > 50:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Maximum 50 delegates per batch submission.",
        )

    cleaned_ref = normalize_optional_str(reference_number)
    if not cleaned_ref:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Reference Number / Bank Transaction # is required.",
        )

    parsed_total_amount: float | None = None
    if amount_paid is not None and str(amount_paid).strip():
        try:
            parsed_total_amount = float(str(amount_paid).strip().replace(",", ""))
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="amount_paid must be a valid number.",
            ) from exc
        if parsed_total_amount < 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="amount_paid cannot be negative.",
            )

    validated_rows: list[dict] = []
    for idx, item in enumerate(raw_items, start=1):
        if not isinstance(item, dict):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Delegate #{idx} entry is invalid.",
            )
        fn = str(item.get("first_name") or "").strip()
        ln = str(item.get("last_name") or "").strip()
        if not fn or not ln:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Delegate #{idx}: first_name and last_name are required.",
            )
        try:
            parsed_age = int(item.get("age"))
        except (TypeError, ValueError) as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Delegate #{idx}: valid age is required.",
            ) from exc
        if parsed_age < 0 or parsed_age > 120:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Delegate #{idx}: age must be between 0 and 120.",
            )
        try:
            norm_role = normalize_role(item.get("role"))
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Delegate #{idx}: {exc}",
            ) from exc

        try:
            row_category, row_is_pk = resolve_category(
                item.get("category"),
                parsed_age,
                parse_bool_flag(str(item.get("is_pk", False)), default=False),
            )
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Delegate #{idx}: {exc}",
            ) from exc

        concerns_raw = str(item.get("concerns") or "").strip()
        validated_rows.append(
            {
                "first_name": fn[:100],
                "last_name": ln[:100],
                "middle_name": normalize_optional_str(item.get("middle_name")),
                "suffix": normalize_suffix(item.get("suffix")),
                "nickname": normalize_optional_str(item.get("nickname")),
                "age": parsed_age,
                "role": norm_role,
                "is_pk": row_is_pk,
                "category": row_category,
                "concerns": (concerns_raw[:500] if concerns_raw else "NA"),
            }
        )

    validate_org_hierarchy(db, zone_id, circuit_id, church_id)
    saved_filename = await _save_proof_upload(proof_of_payment)
    event_settings = get_or_create_event_settings(db)

    count = len(validated_rows)
    total_amount = (
        parsed_total_amount
        if parsed_total_amount is not None
        else float(event_settings.pre_reg_fee) * count
    )
    per_head = round(total_amount / count, 2)
    remainder = round(total_amount - per_head * count, 2)
    clean_contact = normalize_optional_str(contact_number)
    now = utcnow()

    created_ids: list[int] = []
    for i, row in enumerate(validated_rows):
        row_amount = round(per_head + (remainder if i == 0 else 0.0), 2)
        prereg = PreRegistration(
            first_name=row["first_name"],
            last_name=row["last_name"],
            middle_name=row["middle_name"],
            suffix=row["suffix"],
            nickname=row["nickname"],
            age=row["age"],
            role=row["role"],
            is_pk=row["is_pk"],
            category=row["category"],
            concerns=row["concerns"],
            contact_number=clean_contact,
            amount_paid=row_amount,
            reference_number=cleaned_ref,
            proof_of_payment=saved_filename,
            status="pending",
            submission_date=now,
            zone_id=zone_id,
            circuit_id=circuit_id,
            church_id=church_id,
        )
        db.add(prereg)
        db.flush()
        created_ids.append(prereg.id)

    db.commit()
    return [prereg_to_out(_load_prereg_or_404(db, pid)) for pid in created_ids]


# ---------------------------------------------------------------------------
# Admin Pre-Registrations: List & Static Routes (MUST precede /{prereg_id})
# ---------------------------------------------------------------------------


@router.get("/api/pre-registrations", response_model=PreRegistrationListResponse)
def list_pre_registrations(
    search: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    zone_id: int | None = Query(default=None),
    circuit_id: int | None = Query(default=None),
    church_id: int | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> PreRegistrationListResponse:
    stmt = _prereg_query()
    count_stmt = select(func.count(PreRegistration.id))

    filters = []
    if status_filter and status_filter.strip():
        try:
            norm_status = normalize_status(status_filter)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        filters.append(func.lower(PreRegistration.status) == norm_status)
    if zone_id is not None:
        filters.append(PreRegistration.zone_id == zone_id)
    if circuit_id is not None:
        filters.append(PreRegistration.circuit_id == circuit_id)
    if church_id is not None:
        filters.append(PreRegistration.church_id == church_id)

    if search and search.strip():
        term = f"%{search.strip().lower()}%"
        stmt = (
            stmt.join(Zone, PreRegistration.zone_id == Zone.id)
            .join(Circuit, PreRegistration.circuit_id == Circuit.id)
            .join(Church, PreRegistration.church_id == Church.id)
        )
        count_stmt = (
            count_stmt.join(Zone, PreRegistration.zone_id == Zone.id)
            .join(Circuit, PreRegistration.circuit_id == Circuit.id)
            .join(Church, PreRegistration.church_id == Church.id)
        )
        filters.append(
            or_(
                func.lower(PreRegistration.last_name).like(term),
                func.lower(PreRegistration.first_name).like(term),
                func.lower(func.coalesce(PreRegistration.middle_name, "")).like(term),
                func.lower(func.coalesce(PreRegistration.nickname, "")).like(term),
                func.lower(func.coalesce(PreRegistration.contact_number, "")).like(term),
                func.lower(func.coalesce(PreRegistration.reference_number, "")).like(term),
                func.lower(Zone.zone_name).like(term),
                func.lower(Circuit.circuit_name).like(term),
                func.lower(Church.church_name).like(term),
            )
        )

    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    total = db.scalar(count_stmt) or 0
    items = db.scalars(
        stmt.order_by(PreRegistration.id.desc()).offset((page - 1) * page_size).limit(page_size)
    ).all()

    return PreRegistrationListResponse(
        items=[prereg_to_out(p) for p in items],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/api/pre-registrations/csv-template")
def download_csv_template(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Response:
    """Return a downloadable CSV template with valid NEMD hierarchy sample rows."""
    event_settings = get_or_create_event_settings(db)
    fee_str = f"{event_settings.pre_reg_fee:g}"
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "last_name",
            "first_name",
            "middle_name",
            "suffix",
            "nickname",
            "age",
            "role",
            "is_pk",
            "category",
            "concerns",
            "contact_number",
            "amount_paid",
            "reference_number",
            "zone_name",
            "circuit_name",
            "church_name",
        ]
    )
    writer.writerow(
        [
            "Reyes",
            "Maria",
            "Clara",
            "",
            "Ria",
            "17",
            "delegate",
            "no",
            "NA",
            "09171234567",
            fee_str,
            "GCASH-100234",
            "Zone 1",
            "Mt. Olives",
            "Tagum Alliance Gospel Church",
        ]
    )
    writer.writerow(
        [
            "Santos",
            "Pedro",
            "Luis",
            "Jr.",
            "Ptr. Pete",
            "39",
            "pastor",
            "no",
            "NA",
            "09189876543",
            fee_str,
            "GCASH-100235",
            "Zone 4",
            "Cluster 3: Agusan Norte/Surigao Norte Churches",
            "Butuan City Alliance Church",
        ]
    )

    return Response(
        content=output.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="pre_registrations_template.csv"'},
    )


@router.post("/api/pre-registrations/import-csv", response_model=CsvImportResponse)
async def import_pre_registrations_csv(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> CsvImportResponse:
    """Import pre-registrations from CSV with case-insensitive church/circuit/zone lookup."""
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded CSV file is empty.",
        )

    try:
        text_content = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        text_content = raw_bytes.decode("latin-1")

    reader = csv.DictReader(io.StringIO(text_content))
    if not reader.fieldnames:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="CSV file does not contain a header row.",
        )

    # Pre-load hierarchy for fast case-insensitive lookups
    churches = db.scalars(
        select(Church).options(joinedload(Church.circuit).joinedload(Circuit.zone))
    ).all()

    churches_by_name: dict[str, list[Church]] = {}
    for ch in churches:
        key = ch.church_name.strip().lower()
        churches_by_name.setdefault(key, []).append(ch)

    # Track existing pre-registrations to avoid duplicates
    existing_keys: set[tuple[str, str, str, int]] = set()
    for row in db.execute(
        select(
            PreRegistration.last_name,
            PreRegistration.first_name,
            PreRegistration.suffix,
            PreRegistration.church_id,
        )
    ).all():
        existing_keys.add(
            (
                (row[0] or "").strip().lower(),
                (row[1] or "").strip().lower(),
                (row[2] or "").strip().lower(),
                row[3],
            )
        )

    def _norm_row(raw_row: dict) -> dict[str, str]:
        normalized: dict[str, str] = {}
        for k, v in raw_row.items():
            if k is None:
                continue
            nk = "_".join(k.strip().lower().replace("-", "_").split())
            normalized[nk] = (v or "").strip()
        return normalized

    event_settings = get_or_create_event_settings(db)
    imported = 0
    skipped = 0
    failed = 0
    errors: list[str] = []

    for row_num, raw_row in enumerate(reader, start=2):
        row = _norm_row(raw_row)
        if not any(row.values()):
            continue

        last_name = row.get("last_name", "")
        first_name = row.get("first_name", "")
        middle_name = normalize_optional_str(row.get("middle_name"))
        suffix = normalize_suffix(row.get("suffix"))
        nickname = normalize_optional_str(row.get("nickname"))
        age_raw = row.get("age", "")
        role_raw = row.get("role", "delegate")
        is_pk_raw = row.get("is_pk") or row.get("pk") or "no"
        category_raw = row.get("category") or ""
        concerns = row.get("concerns") or "NA"
        contact_number = normalize_optional_str(row.get("contact_number") or row.get("contact"))
        amount_raw = row.get("amount_paid") or row.get("amount") or ""
        reference_number = normalize_optional_str(
            row.get("reference_number") or row.get("reference")
        )
        zone_name = (row.get("zone_name") or row.get("zone") or "").strip()
        circuit_name = (row.get("circuit_name") or row.get("circuit") or "").strip()
        church_name = (row.get("church_name") or row.get("church") or "").strip()

        if not last_name or not first_name:
            failed += 1
            errors.append(f"Row {row_num}: Missing required first_name or last_name.")
            continue

        try:
            age = int(age_raw)
            if age < 0 or age > 120:
                raise ValueError("out of range")
        except ValueError:
            failed += 1
            errors.append(f"Row {row_num}: Invalid age '{age_raw}'.")
            continue

        try:
            norm_role = normalize_role(role_raw)
        except ValueError as exc:
            failed += 1
            errors.append(f"Row {row_num}: {exc}")
            continue

        try:
            norm_category, norm_is_pk = resolve_category(
                category_raw, age, parse_bool_flag(is_pk_raw, default=False)
            )
        except ValueError as exc:
            failed += 1
            errors.append(f"Row {row_num}: {exc}")
            continue

        parsed_amount: float | None = None
        if amount_raw:
            try:
                parsed_amount = float(amount_raw.replace(",", ""))
                if parsed_amount < 0:
                    raise ValueError("negative")
            except ValueError:
                failed += 1
                errors.append(f"Row {row_num}: Invalid amount_paid '{amount_raw}'.")
                continue

        if not church_name:
            failed += 1
            errors.append(f"Row {row_num}: Missing required church_name.")
            continue

        candidates = churches_by_name.get(church_name.lower(), [])
        if not candidates:
            failed += 1
            errors.append(f"Row {row_num}: Church '{church_name}' not found.")
            continue

        matched_church: Church | None = None
        filtered = candidates
        if circuit_name:
            filtered = [
                c
                for c in filtered
                if c.circuit and c.circuit.circuit_name.strip().lower() == circuit_name.lower()
            ]
        if zone_name:
            filtered = [
                c
                for c in filtered
                if c.circuit
                and c.circuit.zone
                and c.circuit.zone.zone_name.strip().lower() == zone_name.lower()
            ]

        if len(filtered) == 1:
            matched_church = filtered[0]
        elif len(filtered) > 1:
            matched_church = filtered[0]
        else:
            failed += 1
            errors.append(
                f"Row {row_num}: Church '{church_name}' does not match circuit '{circuit_name}' / zone '{zone_name}'."
            )
            continue

        dedup_key = (
            last_name.lower(),
            first_name.lower(),
            suffix.lower(),
            matched_church.id,
        )
        if dedup_key in existing_keys:
            skipped += 1
            continue

        prereg = PreRegistration(
            last_name=last_name,
            first_name=first_name,
            middle_name=middle_name,
            suffix=suffix,
            nickname=nickname,
            age=age,
            role=norm_role,
            is_pk=norm_is_pk,
            category=norm_category,
            concerns=concerns if concerns.strip() else "NA",
            contact_number=contact_number,
            amount_paid=parsed_amount if parsed_amount is not None else float(event_settings.pre_reg_fee),
            reference_number=reference_number,
            status="pending",
            submission_date=utcnow(),
            zone_id=matched_church.circuit.zone_id,
            circuit_id=matched_church.circuit_id,
            church_id=matched_church.id,
        )
        db.add(prereg)
        existing_keys.add(dedup_key)
        imported += 1

    db.commit()
    return CsvImportResponse(
        imported=imported,
        skipped=skipped,
        failed=failed,
        errors=errors,
    )


@router.post(
    "/api/pre-registrations",
    response_model=PreRegistrationOut,
    status_code=status.HTTP_201_CREATED,
)
def admin_create_pre_registration(
    payload: PreRegistrationCreate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> PreRegistrationOut:
    validate_org_hierarchy(db, payload.zone_id, payload.circuit_id, payload.church_id)
    event_settings = get_or_create_event_settings(db)
    resolved_amount = (
        payload.amount_paid if payload.amount_paid is not None else float(event_settings.pre_reg_fee)
    )

    prereg = PreRegistration(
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
        contact_number=payload.contact_number,
        amount_paid=resolved_amount,
        reference_number=payload.reference_number,
        status=payload.status,
        submission_date=utcnow(),
        zone_id=payload.zone_id,
        circuit_id=payload.circuit_id,
        church_id=payload.church_id,
    )
    db.add(prereg)
    db.commit()

    loaded = _load_prereg_or_404(db, prereg.id)
    return prereg_to_out(loaded)


@router.post(
    "/api/public/pre-registrations/batch",
    response_model=list[PreRegistrationOut],
    status_code=status.HTTP_201_CREATED,
)
async def public_create_pre_registration_batch(
    delegates_json: str = Form(...),
    contact_number: str | None = Form(default=None, max_length=30),
    amount_paid: str | None = Form(default=None, max_length=20),
    reference_number: str | None = Form(default=None, max_length=100),
    zone_id: int = Form(...),
    circuit_id: int = Form(...),
    church_id: int = Form(...),
    proof_of_payment: UploadFile | None = File(default=None),
    db: Session = Depends(get_db),
) -> list[PreRegistrationOut]:
    try:
        raw_items = json.loads(delegates_json)
    except (ValueError, TypeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid delegates payload.",
        ) from exc

    if not isinstance(raw_items, list) or len(raw_items) == 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please include at least one delegate in the group.",
        )
    if len(raw_items) > 50:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Maximum 50 delegates per batch submission.",
        )

    cleaned_ref = normalize_optional_str(reference_number)
    if not cleaned_ref:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Reference Number / Bank Transaction # is required.",
        )

    parsed_total_amount: float | None = None
    if amount_paid is not None and str(amount_paid).strip():
        try:
            parsed_total_amount = float(str(amount_paid).strip().replace(",", ""))
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="amount_paid must be a valid number.",
            ) from exc
        if parsed_total_amount < 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="amount_paid cannot be negative.",
            )

    validated_rows: list[dict] = []
    for idx, item in enumerate(raw_items, start=1):
        if not isinstance(item, dict):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Delegate #{idx} entry is invalid.",
            )
        fn = str(item.get("first_name") or "").strip()
        ln = str(item.get("last_name") or "").strip()
        if not fn or not ln:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Delegate #{idx}: first_name and last_name are required.",
            )
        try:
            parsed_age = int(item.get("age"))
        except (TypeError, ValueError) as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Delegate #{idx}: valid age is required.",
            ) from exc
        if parsed_age < 0 or parsed_age > 120:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Delegate #{idx}: age must be between 0 and 120.",
            )
        try:
            norm_role = normalize_role(item.get("role"))
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Delegate #{idx}: {exc}",
            ) from exc

        try:
            row_category, row_is_pk = resolve_category(
                item.get("category"),
                parsed_age,
                parse_bool_flag(str(item.get("is_pk", False)), default=False),
            )
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Delegate #{idx}: {exc}",
            ) from exc

        concerns_raw = str(item.get("concerns") or "").strip()
        validated_rows.append(
            {
                "first_name": fn[:100],
                "last_name": ln[:100],
                "middle_name": normalize_optional_str(item.get("middle_name")),
                "suffix": normalize_suffix(item.get("suffix")),
                "nickname": normalize_optional_str(item.get("nickname")),
                "age": parsed_age,
                "role": norm_role,
                "is_pk": row_is_pk,
                "category": row_category,
                "concerns": (concerns_raw[:500] if concerns_raw else "NA"),
            }
        )

    validate_org_hierarchy(db, zone_id, circuit_id, church_id)
    saved_filename = await _save_proof_upload(proof_of_payment)
    event_settings = get_or_create_event_settings(db)

    count = len(validated_rows)
    total_amount = (
        parsed_total_amount
        if parsed_total_amount is not None
        else float(event_settings.pre_reg_fee) * count
    )
    per_head = round(total_amount / count, 2)
    remainder = round(total_amount - per_head * count, 2)
    clean_contact = normalize_optional_str(contact_number)
    now = utcnow()

    created_ids: list[int] = []
    for i, row in enumerate(validated_rows):
        row_amount = round(per_head + (remainder if i == 0 else 0.0), 2)
        prereg = PreRegistration(
            first_name=row["first_name"],
            last_name=row["last_name"],
            middle_name=row["middle_name"],
            suffix=row["suffix"],
            nickname=row["nickname"],
            age=row["age"],
            role=row["role"],
            is_pk=row["is_pk"],
            category=row["category"],
            concerns=row["concerns"],
            contact_number=clean_contact,
            amount_paid=row_amount,
            reference_number=cleaned_ref,
            proof_of_payment=saved_filename,
            status="pending",
            submission_date=now,
            zone_id=zone_id,
            circuit_id=circuit_id,
            church_id=church_id,
        )
        db.add(prereg)
        db.flush()
        created_ids.append(prereg.id)

    db.commit()
    return [prereg_to_out(_load_prereg_or_404(db, pid)) for pid in created_ids]


# ---------------------------------------------------------------------------
# Parameterized Admin Pre-Registration Routes (/{prereg_id})
# ---------------------------------------------------------------------------


@router.get("/api/pre-registrations/{prereg_id}", response_model=PreRegistrationOut)
def get_pre_registration(
    prereg_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> PreRegistrationOut:
    prereg = _load_prereg_or_404(db, prereg_id)
    return prereg_to_out(prereg)


@router.put("/api/pre-registrations/{prereg_id}", response_model=PreRegistrationOut)
def update_pre_registration(
    prereg_id: int,
    payload: PreRegistrationUpdate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> PreRegistrationOut:
    prereg = _load_prereg_or_404(db, prereg_id)
    data = payload.model_dump(exclude_unset=True)

    new_zone_id = data.get("zone_id", prereg.zone_id)
    new_circuit_id = data.get("circuit_id", prereg.circuit_id)
    new_church_id = data.get("church_id", prereg.church_id)
    validate_org_hierarchy(db, new_zone_id, new_circuit_id, new_church_id)

    if "category" in data or "age" in data or "is_pk" in data:
        try:
            current_category = data.get("category", prereg.category)
            if data.get("is_pk") is False and "category" not in data and current_category == "pk":
                current_category = None  # unticking PK also clears the PK category
            data["category"], data["is_pk"] = resolve_category(
                current_category,
                data.get("age", prereg.age),
                bool(data.get("is_pk", prereg.is_pk)),
            )
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    for field_name, value in data.items():
        if field_name in ("registration_type", "fee_note"):
            continue
        if field_name == "concerns" and (value is None or not str(value).strip()):
            value = "NA"
        setattr(prereg, field_name, value)

    db.commit()
    refreshed = _load_prereg_or_404(db, prereg.id)
    return prereg_to_out(refreshed)


@router.delete("/api/pre-registrations/{prereg_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_pre_registration(
    prereg_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Response:
    prereg = db.get(PreRegistration, prereg_id)
    if prereg is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pre-registration not found.",
        )

    # Remove uploaded proof file if it exists on disk
    if prereg.proof_of_payment:
        file_path = UPLOAD_DIR / Path(prereg.proof_of_payment).name
        if file_path.is_file():
            try:
                file_path.unlink()
            except OSError:
                pass

    db.delete(prereg)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/api/pre-registrations/{prereg_id}/approve",
    response_model=PreRegistrationApproveResponse,
)
def approve_pre_registration(
    prereg_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> PreRegistrationApproveResponse:
    """Approve a pre-registration and convert it into a confirmed Delegate record."""
    prereg = _load_prereg_or_404(db, prereg_id)

    if prereg.status == "approved":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Pre-registration has already been approved.",
        )

    validate_org_hierarchy(db, prereg.zone_id, prereg.circuit_id, prereg.church_id)
    assert_unique_delegate(
        db,
        last_name=prereg.last_name,
        first_name=prereg.first_name,
        suffix=prereg.suffix or "",
        church_id=prereg.church_id,
    )

    event_settings = get_or_create_event_settings(db)
    resolved_amount = (
        prereg.amount_paid if prereg.amount_paid is not None else float(event_settings.pre_reg_fee)
    )

    delegate = Delegate(
        last_name=prereg.last_name,
        first_name=prereg.first_name,
        middle_name=prereg.middle_name,
        suffix=prereg.suffix or "",
        nickname=prereg.nickname,
        age=prereg.age,
        role=prereg.role,
        is_pk=bool(prereg.is_pk),
        category=prereg.category,
        concerns=prereg.concerns or "NA",
        registration_type="pre_registration",
        amount_paid=resolved_amount,
        zone_id=prereg.zone_id,
        circuit_id=prereg.circuit_id,
        church_id=prereg.church_id,
    )
    prereg.status = "approved"
    db.add(delegate)

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        full_name = format_delegate_full_name(prereg.first_name, prereg.last_name, prereg.suffix or "")
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Duplicate delegate: {full_name} is already registered in this church.",
        ) from exc

    loaded_prereg = _load_prereg_or_404(db, prereg.id)
    loaded_delegate = db.scalar(
        select(Delegate)
        .options(
            joinedload(Delegate.zone),
            joinedload(Delegate.circuit),
            joinedload(Delegate.church),
        )
        .where(Delegate.id == delegate.id)
    )
    assert loaded_delegate is not None

    return PreRegistrationApproveResponse(
        pre_registration=prereg_to_out(loaded_prereg),
        delegate=delegate_to_out(loaded_delegate),
    )
