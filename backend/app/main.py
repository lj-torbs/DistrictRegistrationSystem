"""FastAPI application entrypoint with lifespan DB init/seeding, CORS, and static uploads."""

from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.config import CORS_ORIGINS, UPLOAD_DIR
from app.database import Base, SessionLocal, engine, run_schema_migrations
from app.routers import analytics, auth, delegates, expenses, officers, organization, preregistrations, settings
from app.seed import seed_database

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize SQLite tables, ensure upload dir exists, and seed default NEMD data."""
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(bind=engine)
    run_schema_migrations(engine)
    with SessionLocal() as db:
        seed_database(db)
    logger.info("ZoneID backend startup complete. Upload dir: %s", UPLOAD_DIR)
    yield


app = FastAPI(
    title="ZoneID — NEMD District Registration System API",
    version="2.0.0",
    description="REST API for NEMD District Registration, Pre-Registration, Analytics, Excel Export, and PDF ID Cards.",
    lifespan=lifespan,
)

@app.middleware("http")
async def add_security_headers(request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    if request.url.path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=CORS_ORIGINS != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount uploads directory for proof-of-payment files
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")

# Register routers
app.include_router(auth.router)
app.include_router(officers.router)
app.include_router(organization.router)
app.include_router(delegates.router)
app.include_router(preregistrations.router)
app.include_router(analytics.router)
app.include_router(settings.router)
app.include_router(expenses.router)
