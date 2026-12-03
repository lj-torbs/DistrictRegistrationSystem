"""Application configuration loaded from environment variables."""

import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent.parent

DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./data/zoneid.db")
UPLOAD_DIR: Path = Path(os.getenv("UPLOAD_DIR", "./uploads")).resolve()

JWT_SECRET_KEY: str = (
    os.getenv("JWT_SECRET_KEY")
    or os.getenv("JWT_SECRET")
    or os.getenv("SECRET_KEY")
    or "zoneid-nemd-dev-secret-change-in-production-2025"
)
JWT_ALGORITHM: str = os.getenv("JWT_ALGORITHM", "HS256")
JWT_EXPIRE_MINUTES: int = int(os.getenv("JWT_EXPIRE_MINUTES", "1440"))

_cors_raw = os.getenv("CORS_ORIGINS", "*").strip()
CORS_ORIGINS: list[str] = (
    ["*"] if _cors_raw == "*" else [origin.strip() for origin in _cors_raw.split(",") if origin.strip()]
)

MAX_UPLOAD_SIZE_BYTES: int = int(os.getenv("MAX_UPLOAD_SIZE_BYTES", str(10 * 1024 * 1024)))
ALLOWED_UPLOAD_EXTENSIONS: set[str] = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".pdf"}
