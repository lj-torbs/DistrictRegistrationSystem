# DistrictRegistrationSystem (ZoneID v2) — Shared API & Architecture Contract

> Single source of truth for `backend-dev`, `frontend-dev`, `devops-docker`, and `qa-verifier`.

## 1. Stack & Ports
- **Backend**: Python 3.11+ / FastAPI / SQLAlchemy 2.x / SQLite & PostgreSQL (`openpyxl` for Excel, `reportlab` for PDF ID cards, A5 vouchers & A4 cash flow reports, `PyJWT` + `bcrypt` for auth)
- **Frontend**: React 18+ / Vite / TypeScript / Tailwind CSS / Lucide Icons / Recharts / React Router (uses `CustomSelect`; zero native `<select>` elements or `Sparkles` icons)
- **Database**: SQLite at `DATABASE_URL` (default `sqlite:///./data/zoneid.db`) or PostgreSQL (`postgresql+psycopg://...`), with idempotent startup migrations in `run_schema_migrations(engine)`
- **Uploads**: Local filesystem at `UPLOAD_DIR` (default `./uploads`), served at `/uploads/<filename>` (or Supabase Storage when configured)
- **Docker Ports**:
  - Frontend (Nginx): `http://localhost:3000` (container port `80`)
  - Backend (Uvicorn): `http://localhost:8000` (container port `8000`)
  - Nginx proxies `/api/` -> `http://backend:8000/api/` and `/uploads/` -> `http://backend:8000/uploads/`
  - Frontend uses relative base URL `/api` (or `VITE_API_URL` when deployed separately)

## 2. Domain Enums & Computed Values
- **Role**: `"delegate" | "pastor" | "driver" | "guardian" | "working committee"` (default `"delegate"`)
- **Registration Type**: `"onsite" | "pre_registration"` (default `"onsite"`)
- **Pastor's Kid (`is_pk`)**: boolean (`false` default)
- **Pre-Registration Status**: `"pending" | "approved" | "rejected"` (default `"pending"`)
- **Age Category** (computed):
  - `age < 12` → `"Children"`
  - `12 <= age < 18` → `"Young Teens"`
  - `18 <= age <= 30` → `"Young People"`
  - `age > 30` → `"Adults"`
- **Delegate Uniqueness**: `(last_name, first_name, suffix, church_id)` unique per church (normalized/stripped; empty string default for `suffix`). Conflict returns HTTP `409` with `{"detail": "Duplicate delegate: <Full Name> is already registered in this church."}`.
- **Receipt & Reference Number Rules (R1)**:
  - **Church Contributions** (`PATCH /api/churches/{id}/contribution`): `receipt_number` is **required** (non-blank) when `contribution_paid=true` (preserves existing receipt if omitted on an already-paid church, rejects explicit blank `""` with `422`, and clears `contribution_receipt_number` when marked unpaid). Supports quick presets ₱700.00 (Established Churches), ₱500.00 (Church Planters), or custom amounts.
  - **Public Pre-Registration** (`POST /api/public/pre-registrations`): `reference_number` (GCash / Bank Transaction #) is **required** (non-blank; returns `422` if missing or whitespace).
  - **On-Site Delegate Registration** (`POST /api/delegates`, `POST /api/delegates/batch`): No `receipt_number` is required or collected.

## 3. Seed Data (Auto-seeded idempotently on startup)
- **Default Event Settings**: `event_name="SIDLAK 2026"`, `pre_reg_fee=720.0`, `onsite_fee=750.0`, `church_contribution_fee=0.0`.
- **9 Budget Categories (`budget_categories`)** (seeded if missing; existing officer edits to `allocated_amount` are never overwritten):
  - `HONORARIUM`: `39000.0`
  - `SUPPLIES`: `6000.0`
  - `FOOD`: `252000.0`
  - `MEDICINE/HEALTH`: `0.0`
  - `FUEL`: `0.0`
  - `MISC`: `50000.0`
  - `RENTAL`: `40000.0`
  - `PRIZES`: `19500.0`
  - `OBLIGATIONS`: `25000.0`
- **NEMD Church Hierarchy**: 4 Zones (`Zone 1`–`Zone 4`), 10 Circuits/Clusters, and 143 Churches.
- **Optional Sample Delegates**: Seeded when `SEED_SAMPLE_DELEGATES=true` and `delegates` is empty.

## 4. API Endpoints

### Health & Auth
| Method | Path | Auth | Request | Response |
| --- | --- | --- | --- | --- |
| `GET` | `/api/health` | Public | — | `{"status": "ok", "database": "connected"}` |
| `POST` | `/api/auth/login` | Public | `{"email": str, "password": str}` | `200 {"access_token": str, "token_type": "bearer", "user": UserOut}` (`UserOut`: `id`, `name`, `email`, `is_admin`, `is_active`, `role_label`, `created_at`). Returns `403` if account is deactivated (`is_active=false`) and `429` after 5 failed attempts in 15 min. |
| `POST` | `/api/auth/register` | Disabled | — | **Always `403 Forbidden`** (`{"detail": "Public registration is disabled. Officer accounts are managed by administrators."}`) for anonymous, non-admin, and admin callers alike. |
| `GET` | `/api/auth/me` | Bearer | — | `UserOut` (`id`, `name`, `email`, `is_admin`, `is_active`, `role_label`, `created_at`) |

### Officer Management (Admin Only — `Depends(require_admin)`)
All `/api/officers*` endpoints require an active administrator (`401` if unauthenticated or `is_active=false`; `403` if authenticated non-admin officer).

`OfficerOut`:
```json
{
  "id": 2,
  "name": "Treasurer Jane",
  "email": "treasurer.jane@nemd.org",
  "is_admin": false,
  "is_active": true,
  "role_label": "Treasurer",
  "created_at": "2026-12-08T01:00:00Z",
  "updated_at": "2026-12-08T01:00:00Z"
}
```

| Method | Path | Query / Body | Response |
| --- | --- | --- | --- |
| `GET` | `/api/officers` | `?search=&status=active\|inactive` | `OfficerOut[]` (ordered by `is_admin DESC, lower(name) ASC, id ASC`) |
| `POST` | `/api/officers` | `{"name": str, "email" \| "username": str (>=2 chars, no spaces), "password": str (10–128 chars), "role_label"?: str \| null, "is_admin"?: bool (default false), "is_active"?: bool (default true)}` | `201 OfficerOut` (`409` duplicate username, `422` validation error) |
| `PUT` | `/api/officers/{id}` | Partial/full `{"name"?, "email" \| "username"?, "role_label"?, "is_admin"?, "is_active"?}` (explicit `null` rejected with `422` for `name`, `email`, `is_admin`, `is_active`; `role_label` accepts `null` or `""` to clear) | `200 OfficerOut` (`400` self-demotion/self-deactivation or demoting/deactivating last active admin, `404` missing, `409` duplicate username) |
| `POST` | `/api/officers/{id}/reset-password` | `{"password": str (10–128 chars)}` | `200 OfficerOut` (`404` missing, `422` validation error) |
| `DELETE` | `/api/officers/{id}` | — | `204` (`400` self-deletion or deleting last active admin, `404` missing; sets `expense_vouchers.created_by_user_id` to `NULL`) |

### Event Settings
| Method | Path | Auth | Request | Response |
| --- | --- | --- | --- | --- |
| `GET` | `/api/public/settings` | Public | — | `EventSettingsOut` (`id`, `event_name`, `event_tagline`, `pre_reg_fee`, `onsite_fee`, `church_contribution_fee`, `updated_at`) |
| `GET` | `/api/settings` | Bearer | — | `EventSettingsOut` |
| `PUT` | `/api/settings` | Bearer | `{"event_name"?, "event_tagline"?, "pre_reg_fee"?, "onsite_fee"?, "church_contribution_fee"?}` | `EventSettingsOut` |

### Public Organization & Pre-Registration (No Auth)
| Method | Path | Request | Response |
| --- | --- | --- | --- |
| `GET` | `/api/public/zones` | — | `[{"id": int, "zone_name": str}]` |
| `GET` | `/api/public/circuits` | `?zone_id=` | `[{"id": int, "circuit_name": str, "zone_id": int}]` |
| `GET` | `/api/public/churches` | `?circuit_id=&zone_id=` | `[{"id": int, "church_name": str, "circuit_id": int}]` |
| `POST` | `/api/public/pre-registrations` | `multipart/form-data`: `first_name`, `last_name`, `middle_name?`, `suffix?`, `nickname?`, `age`, `role?`, `is_pk?`, `concerns?`, `contact_number?`, `amount_paid?`, `reference_number` (**required non-blank**, else `422`), `zone_id`, `circuit_id`, `church_id`, `proof_of_payment?` (file) | `201 PreRegistrationOut` |

### Organization Management (Bearer Required)
| Method | Path | Query / Body | Response |
| --- | --- | --- | --- |
| `GET` | `/api/zones` | `?search=` | `[{"id", "zone_name", "circuits_count", "delegates_count"}]` |
| `POST` | `/api/zones` | `{"zone_name": str}` | `201 ZoneOut` |
| `PUT` | `/api/zones/{id}` | `{"zone_name": str}` | `ZoneOut` |
| `DELETE` | `/api/zones/{id}` | — | `204` |
| `GET` | `/api/circuits` | `?zone_id=&search=` | `[{"id", "circuit_name", "zone_id", "zone_name", "churches_count", "delegates_count"}]` |
| `POST` | `/api/circuits` | `{"circuit_name": str, "zone_id": int}` | `201 CircuitOut` |
| `PUT` | `/api/circuits/{id}` | `{"circuit_name": str, "zone_id": int}` | `CircuitOut` |
| `DELETE` | `/api/circuits/{id}` | — | `204` |
| `GET` | `/api/churches` | `?circuit_id=&zone_id=&contribution_paid=&search=` | `ChurchOut[]` (includes `contribution_paid`, `contribution_amount`, `contribution_paid_at`, `contribution_notes`, `contribution_receipt_number`) |
| `POST` | `/api/churches` | `{"church_name": str, "circuit_id": int}` | `201 ChurchOut` |
| `PUT` | `/api/churches/{id}` | `{"church_name": str, "circuit_id": int}` | `ChurchOut` |
| `PATCH` | `/api/churches/{id}/contribution` | `{"contribution_paid": bool, "contribution_amount"?: float \| null, "receipt_number"?: str \| null, "contribution_notes"?: str \| null}` (requires non-blank `receipt_number` when `contribution_paid=true`, else `422`; accepts `contribution_receipt_number` alias; clears receipt when `contribution_paid=false`) | `ChurchOut` |
| `DELETE` | `/api/churches/{id}` | — | `204` |

### Delegates (Bearer Required)
`DelegateOut`:
```json
{
  "id": 1,
  "last_name": "Dela Cruz",
  "first_name": "Juan",
  "middle_name": "Santos",
  "suffix": "",
  "nickname": "Juan",
  "age": 19,
  "age_category": "Young People",
  "role": "delegate",
  "is_pk": false,
  "concerns": "NA",
  "registration_type": "onsite",
  "amount_paid": 750.0,
  "fee_note": "Discounted / Hangyo",
  "zone_id": 1,
  "zone_name": "Zone 1",
  "circuit_id": 1,
  "circuit_name": "Mt. Olives",
  "church_id": 1,
  "church_name": "Tagum Alliance Gospel Church",
  "created_at": "2026-12-03T10:00:00Z"
}
```
- **Flexible Delegate Fee Override (R2)**:
  - `DelegateCreate`, `DelegateBatchItem`, and `DelegateUpdate` accept `registration_type` (`"onsite"` | `"pre_registration"`), `amount_paid: float | null` (`>= 0`; explicit `0.0` is preserved and never overwritten by default fees; omitted/`null` auto-fills from `event_settings.onsite_fee` or `event_settings.pre_reg_fee`), and optional `fee_note: str | null` (max 255 chars).
  - No `receipt_number` is required for on-site delegate creation.

| Method | Path | Query / Body | Response |
| --- | --- | --- | --- |
| `GET` | `/api/delegates` | `?search=&zone_id=&circuit_id=&church_id=&role=&is_pk=&page=1&page_size=25` | `{"items": DelegateOut[], "total": int, "page": int, "page_size": int}` |
| `GET` | `/api/delegates/by-ids` | `?ids=1,2,3` | `DelegateOut[]` |
| `POST` | `/api/delegates` | `DelegateCreate` | `201 DelegateOut` |
| `POST` | `/api/delegates/batch` | `{"zone_id": int, "circuit_id": int, "church_id": int, "delegates": [DelegateBatchItem]}` | `201 {"created": DelegateOut[], "count": int}` |
| `GET` | `/api/delegates/{id}` | — | `DelegateOut` |
| `PUT` | `/api/delegates/{id}` | `DelegateUpdate` | `DelegateOut` |
| `DELETE` | `/api/delegates/{id}` | — | `204` |
| `POST` | `/api/delegates/bulk-delete` | `{"ids": int[]}` | `{"deleted": int}` |
| `GET` | `/api/delegates/export/xlsx` | `?zone_id=&circuit_id=&church_id=&role=` | `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` (`delegates.xlsx`: includes `Fee Note` in `Delegates Export` sheet & `Receipt Number` in `Church Contributions` sheet) |
| `GET` | `/api/delegates/{id}/id-card` | — | `application/pdf` (A7 styled single ID card) |
| `POST` | `/api/delegates/bulk-id-cards` | `{"ids": int[]}` | `application/pdf` (`delegate_ids.pdf`) |

### Pre-Registrations Admin (Bearer Required)
`PreRegistrationOut`:
```json
{
  "id": 1,
  "last_name": "Reyes",
  "first_name": "Maria",
  "middle_name": null,
  "suffix": "",
  "nickname": "Ria",
  "age": 17,
  "age_category": "Young Teens",
  "role": "delegate",
  "is_pk": false,
  "concerns": "NA",
  "contact_number": "09171234567",
  "amount_paid": 720.0,
  "reference_number": "GCASH12345",
  "proof_of_payment_url": "/uploads/proof_xxx.png",
  "status": "pending",
  "submission_date": "2026-12-03T10:00:00Z",
  "zone_id": 1,
  "zone_name": "Zone 1",
  "circuit_id": 1,
  "circuit_name": "Mt. Olives",
  "church_id": 1,
  "church_name": "Tagum Alliance Gospel Church",
  "created_at": "2026-12-03T10:00:00Z"
}
```
| Method | Path | Query / Body | Response |
| --- | --- | --- | --- |
| `GET` | `/api/pre-registrations` | `?search=&status=&zone_id=&circuit_id=&church_id=&page=1&page_size=25` | `{"items": PreRegistrationOut[], "total": int, "page": int, "page_size": int}` |
| `POST` | `/api/pre-registrations` | JSON `PreRegistrationCreate` | `201 PreRegistrationOut` |
| `GET` | `/api/pre-registrations/{id}` | — | `PreRegistrationOut` |
| `PUT` | `/api/pre-registrations/{id}` | JSON `PreRegistrationUpdate` | `PreRegistrationOut` |
| `DELETE` | `/api/pre-registrations/{id}` | — | `204` |
| `POST` | `/api/pre-registrations/{id}/approve` | — | `{"pre_registration": PreRegistrationOut, "delegate": DelegateOut}` |
| `POST` | `/api/pre-registrations/import-csv` | `multipart/form-data` `file` | `{"imported": int, "skipped": int, "failed": int, "errors": str[]}` |
| `GET` | `/api/pre-registrations/csv-template` | — | `text/csv` downloadable sample CSV template |

### Analytics (Bearer Required)
| Method | Path | Query | Response |
| --- | --- | --- | --- |
| `GET` | `/api/analytics/overview` | — | `AnalyticsOverviewOut` (`total_delegates`, `total_pre_registrations`, `pending_pre_registrations`, `total_churches`, `total_pk`, `total_pastors`, `pending_pastors`, `combined_total_delegates`, `onsite_delegates_count`, `prereg_approved_count`, `onsite_amount_total`, `prereg_approved_amount_total`, `prereg_pending_amount_total`, `confirmed_amount_total`, `registration_amount_total`, `churches_paid_count`, `church_contributions_total`, `grand_total_amount`, `settings`, `zones`, `roles`, `age_categories`, `top_church`) |
| `GET` | `/api/analytics/zone-chart` | `?role=` | `{"total": int, "role": str \| null, "items": ZoneCountItem[]}` |
| `GET` | `/api/analytics/age-chart` | — | `{"items": [{"age": int, "count": int}]}` |

### Expenses, Budget Categories, Vouchers, Cash Flow & Printable PDFs (R3 & R4, Bearer Required)
All `/api/expenses/*` endpoints are accessible to any authenticated officer (`Depends(get_current_user)`). Unauthenticated requests return `401`. Negative `ending_cash_balance` values are explicitly allowed and never blocked or clamped.

`ExpenseVoucherOut`:
```json
{
  "id": 1,
  "voucher_number": "V-2026-0001",
  "voucher_date": "2026-12-08T01:00:00Z",
  "expense_type": "FOOD",
  "receipt_numbers": ["OR-1001", "OR-1002"],
  "prepared_by_delegate_id": 4,
  "prepared_by": "Kyla Mae Ramos",
  "approved_by_delegate_id": 9,
  "approved_by": "Joshua David Torres Jr.",
  "received_by": "Catering Team / Ptr. Cruz",
  "remarks": "Day 1 lunch & snacks",
  "amount": 1500.0,
  "change_returned": 250.0,
  "net_amount": 1250.0,
  "created_at": "2026-12-08T01:00:00Z",
  "updated_at": "2026-12-08T01:00:00Z"
}
```

| Method | Path | Query / Body | Response |
| --- | --- | --- | --- |
| `GET` | `/api/expenses/categories` | — | `BudgetCategoryOut[]` (all 9 categories ordered by `sort_order`, with `allocated_amount`, `spent_amount`, `remaining_amount`) |
| `PUT` | `/api/expenses/categories/{id}` | `{"allocated_amount": float}` (`>= 0`) | `BudgetCategoryOut` |
| `GET` | `/api/expenses/working-committee` | — | `WorkingCommitteeMemberOut[]` (`id`, `full_name`, `nickname`, `church_name`, `zone_name`) for delegates with `role == "working committee"` |
| `GET` | `/api/expenses/vouchers` | `?expense_type=&search=` | `ExpenseVoucherOut[]` (ordered newest first) |
| `POST` | `/api/expenses/vouchers` | `{"voucher_date"?, "expense_type", "receipt_numbers": str[], "prepared_by_delegate_id": int, "approved_by_delegate_id": int, "received_by": str, "remarks"?, "amount": float, "change_returned"?: float}` (auto-generates `V-2026-XXXX`; validates Working Committee delegate IDs & `change_returned <= amount`, else `422`) | `201 ExpenseVoucherOut` |
| `GET` | `/api/expenses/vouchers/{id}` | — | `ExpenseVoucherOut` |
| `PUT` | `/api/expenses/vouchers/{id}` | `ExpenseVoucherUpdate` (partial/full; preserves existing `prepared_by`/`approved_by` snapshots when unchanged) | `ExpenseVoucherOut` |
| `PATCH` | `/api/expenses/vouchers/{id}/sukli` | `{"change_returned": float}` (`0 <= change_returned <= voucher.amount`, else `422`) | `ExpenseVoucherOut` (recalculates `net_amount = amount - change_returned`) |
| `DELETE` | `/api/expenses/vouchers/{id}` | — | `204` |
| `GET` | `/api/expenses/cash-flow` | — | `CashFlowSummaryOut` (`onsite_amount_total`, `prereg_approved_amount_total`, `prereg_pending_amount_total`, `confirmed_registrations_total`, `registration_amount_total`, `church_contributions_total`, `total_cash_in`, `confirmed_cash_in`, `total_gross_released`, `total_change_returned`, `total_net_expenses`, `ending_cash_balance`, `confirmed_ending_cash_balance`, `total_budget_allocated`, `vouchers_count`, `categories`) |
| `GET` | `/api/expenses/vouchers/{id}/pdf` | — | `application/pdf` (A5 Landscape `210mm x 148mm` voucher PDF with official NEMD/AYP/SIDLAK 2026 heading & logo) |
| `GET` | `/api/expenses/summary-pdf` | — | `application/pdf` (A4 Portrait multi-page Registration & Cash Flow Summary Report PDF with official heading & logo) |
