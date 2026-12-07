# SIDLAK 2026 — NEMD District Youth Convention Registration System
## Project Handoff Document

**Repository:** `https://github.com/lj-torbs/DistrictRegistrationSystem` (branch: `main`, latest commit: `5528c24`)  
**Workspace Path:** `c:\React\DistrictRegistrationSystem`  
**Convention Dates:** December 27–30, 2026 — Zone 1, Davao del Norte Gymnasium, Tagum City  
**Theme:** *SIDLAK 2026: Radiating Christ's Light in Every Season*

---

## 1. Live Production Environment ($0/month)

| Component | Provider | URL / Identifier |
| :--- | :--- | :--- |
| **Frontend (Web App)** | Vercel | `https://sidlak-2026.vercel.app` |
| **Public Pre-Registration Form** | Vercel | `https://sidlak-2026.vercel.app/pre-registration` |
| **Backend API** | Render (Singapore) | `https://sidlak-2026-backend.onrender.com` |
| **API Health Check** | Render | `https://sidlak-2026-backend.onrender.com/api/health` |
| **Database & Payment Proof Storage** | Supabase (`ap-southeast-1`) | Project `sidlak-2026` (ref: `ihdgwojwwmebaelelivm`, bucket: `payment-proofs`) |
| **Keep-Alive Cron** | GitHub Actions | `.github/workflows/keep-alive.yml` (pings `/api/health` every 10 min) |

### Admin / Officer Login
- **Username:** `torbuloloy`
- **Password:** `ljgwapo`
- Public `/register` is disabled (`403` on `POST /api/auth/register`; frontend `/register` redirects to `/login`). Officer and administrator accounts are created and managed in-app at `/officers` by administrators (such as `torbuloloy`). Regular non-admin officers retain full access to Dashboard, Delegates, Pre-Registrations, Churches, Expenses & Cash Flow, and Settings, while `/officers` and `/api/officers*` are restricted to administrators.

---

## 2. Architecture & Tech Stack

- **Frontend (`frontend/`):** React 18 + Vite + TypeScript + Tailwind CSS + Recharts + Lucide Icons (custom portal `CustomSelect`, official `nemd-logo.png` & `favicon.png`, warm gold/ivory/bronze SIDLAK 2026 theme).
- **Backend (`backend/`):** Python 3.11 + FastAPI + SQLAlchemy 2 + Pydantic v2 + ReportLab (A7 ID cards, A5 Landscape Vouchers, A4 Summary PDF) + OpenPyXL (3-sheet `.xlsx` export).
- **Databases:**
  - **Production:** Supabase PostgreSQL (via IPv4 Session Pooler + `psycopg` v3).
  - **Local Docker / Dev:** SQLite (`/app/data/zoneid.db`).
  - **Schema Migrations:** Idempotent startup column migrations in `backend/app/database.py` (`run_schema_migrations`) run automatically on startup for both SQLite and PostgreSQL.

---

## 3. Implemented Features

### A. Registration & Dynamic Fees
- **Reusable Event Settings (`/settings`, `GET/PUT /api/settings`, `GET /api/public/settings`):**
  - Default **Pre-Registration Fee:** `₱720.00`
  - Default **On-Site Fee:** `₱750.00`
  - Editable Event Name, Tagline, and Default Church Contribution Fee for future conventions.
- **Flexible Delegate Fee Overrides:**
  - `CreateDelegatePage` (Individual, Group Cards, and Group Table) and `DelegatesPage` edit modal auto-fill the current rate while allowing staff to override `amount_paid` (including `₱0.00`) and record an optional `fee_note` for discounted/"hangyo" delegates.
- **Receipt & Reference Number Rules:**
  - **Public Pre-Registration (`/pre-registration`):** Requires a non-blank **Reference Number / Bank Transaction #** (GCash or Bank Transfer) before submission (`422` if blank). Includes instant 143-church search and Zone 1–4 quick pills.
  - **On-Site Registration:** Does **not** require a receipt number.
- **Zero Double-Counting Zone Summary & Pastors Count:**
  - Dashboard shows **Total Delegates (Incl. Pre-Reg)**, **Pastors Joined**, **Total Registration Amount**, **Church Contributions Paid (`X / 143`)**, **Registration Financial Summary**, and a per-zone breakdown table (**On-Site**, **Pre-Reg Approved**, **Pre-Reg Pending**, **Combined Total**, **Pastors**, **Total Amount**).
  - Approving a pre-registration converts it into a `Delegate` tagged `registration_type="pre_registration"`, preventing double-counting.

### B. Church Contribution Checklist (`/churches`)
- Seeded with **4 Zones, 10 Circuits/Clusters, 143 Alliance Churches**.
- **Receipt Number Required:** Marking a church **Paid** (`PATCH /api/churches/{id}/contribution`) requires a non-blank `receipt_number`.
- **Quick Fee Presets (Program Design Section XII):**
  - **₱700.00** — Established Churches of NEMD
  - **₱500.00** — Church Planters / Church Planting
  - Custom amount supported.
- **Filters:** Search, Zone, Circuit, and **All / Paid / Unpaid** segmented toggle.

### C. Expenses, Vouchers & Cash Flow (`/expenses`)
- **9 Seeded Editable Budget Categories:**
  - `HONORARIUM` (`₱39,000`), `SUPPLIES` (`₱6,000`), `FOOD` (`₱252,000`), `MEDICINE/HEALTH` (`₱0`), `FUEL` (`₱0`), `MISC` (`₱50,000`), `RENTAL` (`₱40,000`), `PRIZES` (`₱19,500`), `OBLIGATIONS` (`₱25,000`).
- **Voucher Workflow:**
  - Auto-numbered `voucher_number` (`V-2026-0001`, etc.).
  - Multiple `receipt_numbers` per voucher.
  - Clickable `prepared_by` and `approved_by` dropdowns populated from registered **Working Committee** delegates (`GET /api/expenses/working-committee`), plus `received_by` text field, `expense_type`, and `remarks`/breakdown.
  - **`Sukli` (Returned Change):** Click any **Voucher `#`** to declare/update `change_returned` anytime (`net_amount = amount - change_returned`).
- **Cash Flow Dashboard:**
  - `Total Cash In (Registrations + Church Contributions) - Total Net Expenses = Ending Cash Balance`.
  - **Negative balances are allowed cleanly** without validation errors or blocking.

### D. Exports & Printable PDFs
- **A5 Landscape Printable Voucher PDF (`210mm × 148mm`):** `GET /api/expenses/vouchers/{id}/pdf`
- **A4 Registration & Cash Flow Summary PDF:** `GET /api/expenses/summary-pdf`
  - Both include the official **CMACOP / ALLIANCE YOUTH OF THE PHILIPPINES / NORTHEASTERN MINDANAO DISTRICT** heading, `nemd-logo.png`, and `SIDLAK 2026`.
- **A7 Delegate ID Cards PDF:** `GET /api/delegates/{id}/id-card` and `POST /api/delegates/bulk-id-cards`
- **3-Sheet Excel Workbook (`delegates.xlsx`):** `GET /api/delegates/export/xlsx`
  1. `Delegates Export` (with `Fee Note` & financial summary)
  2. `Zone Summary`
  3. `Church Contributions` (with `Receipt Number`)

---

## 4. Key Files Reference

### Backend (`c:\React\DistrictRegistrationSystem\backend`)
- `app/main.py` — FastAPI app lifespan, startup migrations, seeding, router registration
- `app/database.py` — Engine config (SQLite/PostgreSQL) & idempotent `run_schema_migrations`
- `app/models.py` — ORM models (`User`, `EventSettings`, `Zone`, `Circuit`, `Church`, `Delegate`, `PreRegistration`, `BudgetCategory`, `ExpenseVoucher`)
- `app/schemas.py` — Pydantic v2 request/response schemas & validators
- `app/seed.py` — NEMD 143-church hierarchy, default admin (`torbuloloy`), `EventSettings`, and 9 `BudgetCategory` rows (`SEED_SAMPLE_DELEGATES` defaults to `false`)
- `app/routers/auth.py` — Health check, brute-force-throttled login, `/api/auth/me`, and disabled `/api/auth/register` (`403`)
- `app/routers/officers.py` — Admin-only Officer Management CRUD, password reset, and self/last-admin safety guards
- `app/routers/settings.py` — Dynamic settings & fee endpoints
- `app/routers/organization.py` — Zones, Circuits, Churches & Contribution checklist endpoints
- `app/routers/delegates.py` — Delegates CRUD, batch registration, Excel & ID card exports
- `app/routers/preregistrations.py` — Public/Admin pre-registrations, CSV import/template, approval workflow
- `app/routers/analytics.py` — Overview KPIs, zone breakdown, financials, and charts
- `app/routers/expenses.py` — Budget categories, Working Committee lookup, Vouchers, `sukli`, Cash Flow, and PDF endpoints
- `app/services/pdf_cards.py` — A7 Delegate ID Card PDF generator
- `app/services/pdf_reports.py` — A5 Landscape Voucher & A4 Registration/Cash Flow Summary PDF generator
- `app/services/excel_export.py` — 3-sheet styled `.xlsx` workbook builder
- `tests/test_sidlak_features.py` — Backend acceptance & regression test suite (`16/16` passing)

### Frontend (`c:\React\DistrictRegistrationSystem\frontend`)
- `index.html` — Title, Google Fonts (`Cinzel`, `Inter`), `favicon.png`
- `public/nemd-logo.png` & `public/favicon.png` — Official circular NEMD Alliance Youth seal
- `public/sidlak-2026-banner.jpg` — Official SIDLAK 2026 banner
- `src/pages/DashboardPage.tsx` — Overview KPIs, Financial Summary, Zone Summary table, Charts
- `src/pages/CreateDelegatePage.tsx` — Individual & Group registration with fee overrides & live ID card preview
- `src/pages/DelegatesPage.tsx` — Delegates directory, bulk ID cards, Excel export, edit modal with fee override
- `src/pages/PreRegistrationsPage.tsx` — Pre-registration review, approval, proof lightbox, CSV import
- `src/pages/PublicPreRegistrationPage.tsx` — No-login public form with required Reference/Bank Txn #
- `src/pages/ChurchesPage.tsx` — 143-church contribution checklist (₱700/₱500 presets, required Receipt #)
- `src/pages/ExpensesPage.tsx` — Budgets, Vouchers, Working Committee dropdowns, `sukli` modal, Cash Flow, and printable PDFs
- `src/pages/SettingsPage.tsx` — Dynamic registration fees & event metadata
- `src/pages/LoginPage.tsx` — Staff authentication (`/register` redirects to `/login`)
- `src/components/AdminRoute.tsx` — Admin-only route guard (renders clean access-denied notice for non-admin officers)
- `src/pages/OfficersPage.tsx` — Admin-only Officer Management UI (create, edit, role/admin flags, activate/deactivate, reset password, delete)

---

## 5. Local Docker & Verification Commands

Run from `c:\React\DistrictRegistrationSystem`:

```powershell
# Start / rebuild local Docker stack (Frontend :3000, Backend :8000)
npm.cmd run start:rebuild

# Check container status or logs
npm.cmd run status:all
npm.cmd run logs:all

# Stop local Docker stack
npm.cmd run stop:all

# Run backend unit & acceptance tests inside Docker
docker compose exec -T backend python -m unittest discover -s tests -v

# Frontend TypeScript + Vite production build check
Set-Location c:\React\DistrictRegistrationSystem\frontend
npm.cmd run build
```

> **Windows PowerShell Note:** Use `npm.cmd` instead of `npm` if PowerShell blocks `npm.ps1`.
