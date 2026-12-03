# ZoneID — NEMD District Registration System

Modern full-stack district registration, delegate management, pre-registration approval, ID card generation, and analytics platform for the **Northern & Eastern Mindanao District (NEMD)**.

## Tech Stack

- **Backend**: Python 3.11, FastAPI, SQLAlchemy 2, SQLite, ReportLab (PDF ID cards), OpenPyXL (Excel export), JWT authentication
- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Recharts, Lucide Icons, React Router
- **Infrastructure**: Docker, Docker Compose, Nginx reverse proxy with persistent SQLite & uploads volumes

---

## Quick Start with Docker Desktop

### Fastest Way (One Command)
From `c:\React\DistrictRegistrationSystem`:

```bash
npm run start:all
```

*(If Windows PowerShell blocks `npm.ps1`, run `npm.cmd run start:all` in PowerShell or `npm run start:all` in Command Prompt / Git Bash.)*

This automatically:
1. Starts **Docker Desktop** (if it isn't running yet) and waits until the Docker Engine is ready.
2. Launches the containers (`docker compose up -d`).
3. Waits for the health check (`http://localhost:3000/api/health`) and opens `http://localhost:3000` in your browser.

Other convenience scripts:
- `npm run start:rebuild` — Rebuild Docker images after code changes and open the app
- `npm run stop:all` — Stop all containers (`docker compose down`)
- `npm run restart:all` — Restart running containers
- `npm run logs:all` — Tail live container logs
- `npm run status:all` — Show container health & status

---

### Manual Steps
### 1. Prerequisites
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) installed and running

### 2. Configure Environment (Optional)
Copy `.env.example` to `.env` and set a strong `JWT_SECRET` if deploying beyond local development:

```bash
cp .env.example .env
```

On Windows PowerShell:
```powershell
Copy-Item .env.example .env
```

### 3. Build and Start Services
From the repository root:

```bash
docker compose up --build -d
```

Check container status and health:

```bash
docker compose ps
```

View live logs:

```bash
docker compose logs -f
```

### 4. Access the Application

| Service / Page | URL |
| --- | --- |
| **Admin Portal (Frontend)** | `http://localhost:3000` |
| **Public Pre-Registration Form** | `http://localhost:3000/pre-registration` |
| **Backend API Base** | `http://localhost:8000` |
| **Interactive API Docs (Swagger UI)** | `http://localhost:8000/docs` |
| **Health Check** | `http://localhost:8000/api/health` |

### 5. Default Login Credentials

On first startup with an empty database, ZoneID automatically seeds the complete NEMD hierarchy (**4 Zones**, **10 Circuits/Clusters**, **143 Churches**), sample delegates, and default admin accounts:

| Role | Email | Password |
| --- | --- | --- |
| **NEMD Admin** | `admin@nemd.org` | `admin123` |
| **Test User** | `test@example.com` | `password` |

> **Security Note:** Change the default passwords and `JWT_SECRET` before exposing this application to a public network.

### Stopping & Managing Data

- Stop containers (preserves SQLite database and uploaded files):
  ```bash
  docker compose down
  ```
- Stop containers **and delete all persisted data** (resets database and uploads to fresh seed state):
  ```bash
  docker compose down -v
  ```

---

## Local Development (Without Docker)

### Backend (FastAPI)

Requirements: Python 3.11+

```bash
cd backend
python -m venv .venv
```

Activate the virtual environment:
- **Windows (PowerShell)**: `.\.venv\Scripts\Activate.ps1`
- **macOS / Linux**: `source .venv/bin/activate`

Install dependencies and start the development server:

```bash
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

By default, local development uses `sqlite:///./data/zoneid.db` and `./uploads`.

### Frontend (Vite + React)

Requirements: Node.js 20+

```bash
cd frontend
npm install
npm run dev
```

The Vite dev server proxies `/api` and `/uploads` requests to `http://localhost:8000`.

---

## Architecture & Docker Volumes

- **`zoneid-backend`** (`backend/Dockerfile`): Runs Uvicorn on port `8000` with an automated `/api/health` check.
- **`zoneid-frontend`** (`frontend/Dockerfile` + `frontend/nginx.conf`): Multi-stage build using `node:20-alpine` and `nginx:1.27-alpine`, serving the SPA on port `3000` (`:80` in container), proxying `/api/` and `/uploads/` to `backend:8000`, and allowing uploads up to `15MB`.
- **Named Volumes**:
  - `zoneid_db` → mounted at `/app/data` (stores `zoneid.db`)
  - `zoneid_uploads` → mounted at `/app/uploads` (stores GCash proof-of-payment files)

---

## Project Layout

```text
DistrictRegistrationSystem/
├── backend/
│   ├── app/                # FastAPI application, models, routes, PDF/Excel services
│   ├── requirements.txt
│   ├── Dockerfile
│   └── .dockerignore
├── frontend/
│   ├── src/                # React + TypeScript application
│   ├── nginx.conf          # SPA routing + /api & /uploads reverse proxy
│   ├── Dockerfile
│   └── .dockerignore
├── docker-compose.yml      # Multi-container orchestration with healthchecks & volumes
├── .env.example            # Environment variable template
├── API_CONTRACT.md         # Shared API & architecture specification
└── README.md
```
