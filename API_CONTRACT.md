# DistrictRegistrationSystem (ZoneID v2) — Shared API & Architecture Contract

> Single source of truth for `backend-dev`, `frontend-dev`, `devops-docker`, and `qa-verifier`.

## 1. Stack & Ports
- **Backend**: Python 3.11+ / FastAPI / SQLAlchemy 2.x / SQLite (`openpyxl` for Excel, `reportlab` for PDF ID cards, `python-jose` or `PyJWT` + `passlib`/`bcrypt` for auth)
- **Frontend**: React 18+ / Vite / TypeScript / Tailwind CSS / Lucide Icons / Recharts / React Router
- **Database**: SQLite at `DATABASE_URL` (default `sqlite:///./data/zoneid.db`)
- **Uploads**: Local filesystem at `UPLOAD_DIR` (default `./uploads`), served at `/uploads/<filename>`
- **Docker Ports**:
  - Frontend (Nginx): `http://localhost:3000` (container port `80`)
  - Backend (Uvicorn): `http://localhost:8000` (container port `8000`)
  - Nginx proxies `/api/` -> `http://backend:8000/api/` and `/uploads/` -> `http://backend:8000/uploads/`
  - Frontend uses relative base URL `/api` (so both Nginx and Vite dev proxy work seamlessly)

## 2. Domain Enums & Computed Values
- **Role**: `"delegate" | "pastor" | "driver" | "guardian" | "working committee"` (default `"delegate"`)
- **Pastor's Kid (`is_pk`)**: boolean (`false` default)
- **Pre-Registration Status**: `"pending" | "approved" | "rejected"` (default `"pending"`)
- **Age Category** (computed):
  - `age < 12` → `"Children"`
  - `12 <= age < 18` → `"Young Teens"`
  - `18 <= age <= 30` → `"Young People"`
  - `age > 30` → `"Adults"`
- **Delegate Uniqueness**: `(last_name, first_name, suffix, church_id)` unique per church (normalized/stripped; empty string default for `suffix`). Conflict returns HTTP `409` with `{"detail": "Duplicate delegate: <Full Name> is already registered in this church."}`.

## 3. Seed Data (Auto-seeded on startup if DB is empty)
- **Default Admin Users**:
  - `admin@nemd.org` / `admin123` (name: `NEMD Admin`)
  - `test@example.com` / `password` (name: `Test User`)
- **NEMD Church Hierarchy**: Port all 4 Zones (`Zone 1`–`Zone 4`), 10 Circuits/Clusters, and all 143 Churches from `C:\Users\Administrator\.gemini\antigravity\brain\2625c356-8373-42f5-96f2-1471b01cf97f\scratch\ZoneID\database\seeders\DatabaseSeeder.php`.
- **Sample Delegates**: Seed 12 realistic sample delegates across all 4 zones, multiple roles, and age brackets (only when delegates table is empty on fresh boot) so dashboard charts look alive immediately.

## 4. API Endpoints

### Health & Auth
| Method | Path | Auth | Request | Response |
| --- | --- | --- | --- | --- |
| `GET` | `/api/health` | Public | — | `{"status": "ok", "database": "connected"}` |
| `POST` | `/api/auth/login` | Public | `{"email": str, "password": str}` | `{"access_token": str, "token_type": "bearer", "user": {"id": int, "name": str, "email": str}}` |
| `POST` | `/api/auth/register` | Public | `{"name": str, "email": str, "password": str}` | `201` same shape as login |
| `GET` | `/api/auth/me` | Bearer | — | `{"id": int, "name": str, "email": str}` |

### Public Organization & Pre-Registration (No Auth)
| Method | Path | Request | Response |
| --- | --- | --- | --- |
| `GET` | `/api/public/zones` | — | `[{"id": int, "zone_name": str}]` |
| `GET` | `/api/public/circuits` | `?zone_id=` | `[{"id": int, "circuit_name": str, "zone_id": int}]` |
| `GET` | `/api/public/churches` | `?circuit_id=` | `[{"id": int, "church_name": str, "circuit_id": int}]` |
| `POST` | `/api/public/pre-registrations` | `multipart/form-data`: `first_name`, `last_name`, `middle_name?`, `suffix?`, `nickname?`, `age`, `role?`, `is_pk?`, `concerns?`, `contact_number?`, `amount_paid?`, `reference_number?`, `zone_id`, `circuit_id`, `church_id`, `proof_of_payment?` (file) | `201 PreRegistrationOut` |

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
| `GET` | `/api/churches` | `?circuit_id=&zone_id=&search=` | `[{"id", "church_name", "circuit_id", "circuit_name", "zone_id", "zone_name", "delegates_count"}]` |
| `POST` | `/api/churches` | `{"church_name": str, "circuit_id": int}` | `201 ChurchOut` |
| `PUT` | `/api/churches/{id}` | `{"church_name": str, "circuit_id": int}` | `ChurchOut` |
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
| `GET` | `/api/delegates` | `?search=&zone_id=&circuit_id=&church_id=&role=&is_pk=&page=1&page_size=25` | `{"items": DelegateOut[], "total": int, "page": int, "page_size": int}` |
| `GET` | `/api/delegates/by-ids` | `?ids=1,2,3` | `DelegateOut[]` |
| `POST` | `/api/delegates` | `DelegateCreate` | `201 DelegateOut` |
| `POST` | `/api/delegates/batch` | `{"zone_id": int, "circuit_id": int, "church_id": int, "delegates": [DelegateBatchItem]}` | `201 {"created": DelegateOut[], "count": int}` |
| `GET` | `/api/delegates/{id}` | — | `DelegateOut` |
| `PUT` | `/api/delegates/{id}` | `DelegateUpdate` | `DelegateOut` |
| `DELETE` | `/api/delegates/{id}` | — | `204` |
| `POST` | `/api/delegates/bulk-delete` | `{"ids": int[]}` | `{"deleted": int}` |
| `GET` | `/api/delegates/export/xlsx` | `?zone_id=&circuit_id=&church_id=&role=` | `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` (`delegates.xlsx`) |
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
  "amount_paid": 500.0,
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
| `PUT` | `/api/pre-registrations/{id}` | JSON `PreRegistrationUpdate` | `PreRegistrationOut` |
| `DELETE` | `/api/pre-registrations/{id}` | — | `204` |
| `POST` | `/api/pre-registrations/{id}/approve` | — | `{"pre_registration": PreRegistrationOut, "delegate": DelegateOut}` |
| `POST` | `/api/pre-registrations/import-csv` | `multipart/form-data` `file` | `{"imported": int, "skipped": int, "failed": int, "errors": str[]}` |
| `GET` | `/api/pre-registrations/csv-template` | — | `text/csv` downloadable sample CSV template |

### Analytics (Bearer Required)
| Method | Path | Query | Response |
| --- | --- | --- | --- |
| `GET` | `/api/analytics/overview` | — | `{"total_delegates", "total_pre_registrations", "pending_pre_registrations", "total_churches", "total_pk", "zones": [{"zone_id", "zone_name", "count"}], "roles": [{"role", "count"}], "age_categories": [{"category", "count"}], "top_church": {"church_name", "count"} | null}` |
| `GET` | `/api/analytics/zone-chart` | `?role=` | `{"total": int, "role": str | null, "items": [{"zone_id", "zone_name", "count"}]}` |
| `GET` | `/api/analytics/age-chart` | — | `{"items": [{"age": int, "count": int}]}` |
