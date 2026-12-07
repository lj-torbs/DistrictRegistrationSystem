"""Application configuration loaded from environment variables."""

import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent.parent


def _normalize_database_url(raw_url: str) -> str:
    """Normalize PostgreSQL URLs (e.g. Supabase/Render) to SQLAlchemy's psycopg v3 dialect."""
    url = raw_url.strip()
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://") and "+psycopg" not in url.split("://", 1)[0]:
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


DATABASE_URL: str = _normalize_database_url(
    os.getenv("DATABASE_URL", "sqlite:///./data/zoneid.db")
)
UPLOAD_DIR: Path = Path(os.getenv("UPLOAD_DIR", "./uploads")).resolve()

# Optional Supabase Storage (for persistent GCash screenshot uploads on serverless/ephemeral hosts like Render)
SUPABASE_URL: str = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
SUPABASE_SERVICE_ROLE_KEY: str = (
    os.getenv("SUPABASE_SERVICE_ROLE_KEY") or os.getenv("SUPABASE_KEY") or ""
).strip()
SUPABASE_STORAGE_BUCKET: str = os.getenv("SUPABASE_STORAGE_BUCKET", "payment-proofs").strip()

_INSECURE_DEV_JWT_SECRET = "zoneid-nemd-dev-secret-change-in-production-2025"
IS_LOCAL_SQLITE: bool = DATABASE_URL.startswith("sqlite")
JWT_SECRET_KEY: str = (
    os.getenv("JWT_SECRET_KEY")
    or os.getenv("JWT_SECRET")
    or os.getenv("SECRET_KEY")
    or _INSECURE_DEV_JWT_SECRET
)
if JWT_SECRET_KEY == _INSECURE_DEV_JWT_SECRET and not IS_LOCAL_SQLITE:
    # A publicly known signing key would let anyone forge officer tokens.
    raise RuntimeError(
        "JWT_SECRET_KEY must be set to a long random value when using a non-SQLite database."
    )

# Bootstrap officer account. Required (via env) outside local SQLite development.
ADMIN_USERNAME: str = os.getenv("ADMIN_USERNAME", "").strip()
ADMIN_PASSWORD: str = os.getenv("ADMIN_PASSWORD", "")
JWT_ALGORITHM: str = os.getenv("JWT_ALGORITHM", "HS256")
JWT_EXPIRE_MINUTES: int = int(os.getenv("JWT_EXPIRE_MINUTES", "1440"))

_cors_raw = os.getenv("CORS_ORIGINS", "*").strip()
CORS_ORIGINS: list[str] = (
    ["*"] if _cors_raw == "*" else [origin.strip() for origin in _cors_raw.split(",") if origin.strip()]
)

MAX_UPLOAD_SIZE_BYTES: int = int(os.getenv("MAX_UPLOAD_SIZE_BYTES", str(10 * 1024 * 1024)))
ALLOWED_UPLOAD_EXTENSIONS: set[str] = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".pdf"}
