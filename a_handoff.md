# SIDLAK 2026 — NEMD District Youth Convention Registration System
## Project Handoff Document

**Repository:** `https://github.com/lj-torbs/DistrictRegistrationSystem` (branch: `main`, latest commit: `24afc07`)  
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

### Primary Admin Account
- **Username:** `torbuloloy`
- **Password:** `ljgwapo`
- Public self-signup (`/register` and `POST /api/auth/register`) is **permanently disabled** (`403 Forbidden`, `/register` redirects to `/login`). New officer/admin accounts are created in-app via **`/officers`**.

---

## 2. Architecture & Tech Stack

- **Frontend (`frontend/`):** React 18 + Vite + TypeScript + Tailwind CSS + Recharts + Lucide Icons (custom portal `CustomSelect`, zero native `<select>`, zero `Sparkles`, official `nemd-logo.png` & `favicon.png`, warm SIDLAK 2026 bronze/gold/ivory theme + dark mode toggle).
- **Backend (`backend/`):** Python 3.11 + FastAPI + SQLAlchemy 2 + Pydantic v2 + ReportLab (A7 ID cards, A5 Landscape Vouchers, A4 Summary PDF) + OpenPyXL (3-sheet `.xlsx` export).
- **Databases:**
  - **Production:** Supabase PostgreSQL (IPv4 Session Pooler + `psycopg` v3).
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
- **Tabbed Layout:** Organized into 3 tabs (**Expense Vouchers**, **Budget Categories**, and **Cash Flow Breakdown**) beneath a compact 4-KPI summary strip.
- **9 Seeded Editable Budget Categories:**
  - `HONORARIUM` (`₱39,000`), `SUPPLIES` (`₱6,000`), `FOOD` (`₱252,000`), `MEDICINE/HEALTH` (`₱0`), `FUEL` (`₱0`), `MISC` (`₱50,000`), `RENTAL` (`₱40,000`), `PRIZES` (`₱19,500`), `OBLIGATIONS` (`₱25,000`).
- **Voucher Workflow:**
  - Auto-numbered `voucher_number` (`V-2026-0001`, etc.).
  - Multiple `receipt_numbers` per voucher.
  - Clickable `prepared_by` and `approved_by` dropdowns populated from registered **Working Committee** delegates (`GET /api/expenses/working-committee`), plus `received_by` text field, `expense_type`, and `remarks`/breakdown.
  - **`Sukli` (Returned Change):** Click any **Voucher `#`** to declare/update `change_returned` anytime (`net_amount = amount - change_returned`).
- **Cash Flow:**
  - `Total Cash In (Registrations + Church Contributions) - Total Net Expenses = Ending Cash Balance`.
  - **Negative balances are allowed cleanly** without validation errors or blocking.

### D. Admin-Only Officer Management & 1-Time Onboarding Tutorial
- **Officers Management (`/officers`, `/api/officers*`):**
  - Restricted to admin accounts (`torbuloloy` and any account with `is_admin=true`).
  - Admins can list, create (with `name`, `username`, `password`, `role_label`, `is_admin`, `is_active`), edit, reset passwords, activate/deactivate, and delete officer accounts (with last-active-admin & self-demotion/deletion guards).
  - Non-admin officers keep full access to convention workflows including **Expenses & Cash Flow**.
- **1-Time Interactive System Guide (`OnboardingGuideModal.tsx`, `POST /api/auth/complete-tutorial`):**
  - Newly created officer accounts start with `has_completed_tutorial = false`, automatically playing a 5-step interactive walkthrough on first login.
  - Completing or skipping the tour marks `has_completed_tutorial = true` so it never auto-plays again; any officer can replay it anytime via the **Guide** button in the top bar.

### E. Exports & Printable PDFs
- **A5 Landscape Printable Voucher PDF (`210mm × 148mm`):** `GET /api/expenses/vouchers/{id}/pdf`
- **A4 Registration & Cash Flow Summary PDF:** `GET /api/expenses/summary-pdf`
  - Both feature the official **CMACOP / ALLIANCE YOUTH OF THE PHILIPPINES / NORTHEASTERN MINDANAO DISTRICT** heading, `nemd-logo.png`, and `SIDLAK 2026`.
- **A7 Delegate ID Cards PDF:** `GET /api/delegates/{id}/id-card` and `POST /api/delegates/bulk-id-cards`
- **3-Sheet Excel Workbook (`delegates.xlsx`):** `GET /api/delegates/export/xlsx` (`Delegates Export`, `Zone Summary`, `Church Contributions`)

---

## 4. Current Live Demo Data Status

Production Supabase currently holds **client demo seed data** for previewing:
- **20 Confirmed Delegates** (`17` on-site + `3` approved pre-registrations, including 6 Working Committee members, 3 Pastors, and 2 discounted fee overrides) + **2 Pending Pre-Registrations** + **1 Rejected**
- **12 / 143 Paid Churches** (`₱8,000.00`, with `OR-2026-0101` .. `OR-2026-0112`)
- **5 Expense Vouchers** (`V-2026-0001` .. `V-2026-0005`, `₱15,730.00` net expenses, Ending Balance `+₱7,370.00`)

> **Before Convention Day (Dec 27, 2026):** Clear the demo delegates, pre-registrations, expense vouchers, and test church payments if starting from a fresh `0` slate (`SEED_SAMPLE_DELEGATES` remains `false` by default).

---

## 5. Local Development & Docker Commands

Run from `c:\React\DistrictRegistrationSystem`:

```powershell
# Rebuild & start local Docker stack (Frontend :3000, Backend :8000)
npm.cmd run start:rebuild

# Check container status or logs
npm.cmd run status:all
npm.cmd run logs:all

# Stop local Docker stack
npm.cmd run stop:all

# Run backend unit & acceptance tests inside Docker
docker compose exec -T backend python -m unittest discover -s tests -v

# Instant hot-reload frontend dev server (optional, pairs with Docker backend :8000)
Set-Location c:\React\DistrictRegistrationSystem\frontend
npm.cmd run dev

# Production frontend TypeScript + Vite build check
npm.cmd run build
```

> **Windows PowerShell Note:** Use `npm.cmd` instead of `npm` if PowerShell blocks `npm.ps1`.
