"""SQLAlchemy database engine, session factory, and SQLite PRAGMA setup."""

from collections.abc import Generator
import logging
from pathlib import Path

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import DATABASE_URL, UPLOAD_DIR

from app.fees import FEE_EXEMPT_ROLES

logger = logging.getLogger(__name__)


def _ensure_storage_directories() -> None:
    """Create SQLite parent directory and upload directory if they do not exist."""
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

    if DATABASE_URL.startswith("sqlite:///"):
        db_path_str = DATABASE_URL.replace("sqlite:///", "", 1)
        if db_path_str and db_path_str != ":memory:":
            db_path = Path(db_path_str)
            if db_path.parent and str(db_path.parent) not in ("", "."):
                db_path.parent.mkdir(parents=True, exist_ok=True)


_ensure_storage_directories()

is_sqlite = DATABASE_URL.startswith("sqlite")
connect_args = {"check_same_thread": False} if is_sqlite else {}
engine_kwargs: dict = {
    "connect_args": connect_args,
    "future": True,
}
if not is_sqlite:
    # Keep Supabase / Render pooled PostgreSQL connections healthy across idle periods
    engine_kwargs["pool_pre_ping"] = True
    engine_kwargs["pool_recycle"] = 300

engine = create_engine(DATABASE_URL, **engine_kwargs)


@event.listens_for(Engine, "connect")
def _set_sqlite_pragma(dbapi_connection, _connection_record) -> None:
    """Enable SQLite foreign key enforcement and WAL mode for better concurrency."""
    if DATABASE_URL.startswith("sqlite"):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, class_=Session)


class Base(DeclarativeBase):
    """Declarative base class for all ORM models."""


def run_schema_migrations(target_engine: Engine) -> None:
    """Idempotently add newly introduced columns on existing SQLite/PostgreSQL tables."""
    inspector = inspect(target_engine)
    existing_tables = set(inspector.get_table_names())
    is_postgres = target_engine.dialect.name == "postgresql"

    float_type = "DOUBLE PRECISION" if is_postgres else "FLOAT"
    bool_false_col = "BOOLEAN NOT NULL DEFAULT FALSE" if is_postgres else "BOOLEAN NOT NULL DEFAULT 0"
    bool_true_col = "BOOLEAN NOT NULL DEFAULT TRUE" if is_postgres else "BOOLEAN NOT NULL DEFAULT 1"
    ts_type = "TIMESTAMP WITH TIME ZONE" if is_postgres else "DATETIME"
    ts_now_default = (
        "TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()"
        if is_postgres
        else "DATETIME NOT NULL DEFAULT '2026-01-01T00:00:00Z'"
    )

    migrations: dict[str, list[tuple[str, str]]] = {
        "event_settings": [
            ("church_contribution_fee", f"{float_type} NOT NULL DEFAULT 0"),
        ],
        "users": [
            ("is_admin", bool_false_col),
            ("is_active", bool_true_col),
            ("can_view_finance", bool_true_col),
            ("can_toggle_food", bool_false_col),
            ("has_completed_tutorial", bool_true_col),
            ("role_label", "VARCHAR(80)"),
            ("updated_at", ts_now_default),
        ],
        "delegates": [
            ("registration_type", "VARCHAR(30) NOT NULL DEFAULT 'onsite'"),
            ("amount_paid", float_type),
            ("fee_note", "TEXT"),
            ("category", "VARCHAR(30)"),
            ("include_food", bool_true_col),
        ],
        "pre_registrations": [
            ("category", "VARCHAR(30)"),
        ],
        "churches": [
            ("contribution_paid", bool_false_col),
            ("contribution_amount", float_type),
            ("contribution_paid_at", ts_type),
            ("contribution_notes", "TEXT"),
            ("contribution_receipt_number", "VARCHAR(120)"),
        ],
        "budget_categories": [
            ("sort_order", "INTEGER NOT NULL DEFAULT 0"),
            ("updated_at", ts_now_default),
        ],
        "expense_vouchers": [
            ("receipt_numbers", "TEXT NOT NULL DEFAULT '[]'"),
            ("prepared_by_delegate_id", "INTEGER"),
            ("approved_by_delegate_id", "INTEGER"),
            ("change_returned", f"{float_type} NOT NULL DEFAULT 0"),
            ("created_by_user_id", "INTEGER"),
        ],
    }

    with target_engine.begin() as conn:
        for table_name, columns in migrations.items():
            if table_name not in existing_tables:
                continue
            existing_cols = {col["name"] for col in inspector.get_columns(table_name)}
            for col_name, col_ddl in columns:
                if col_name not in existing_cols:
                    conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_ddl}"))
                    logger.info("Schema migration: added column %s.%s", table_name, col_name)

        # Age became optional: relax NOT NULL on existing PostgreSQL tables. SQLite cannot
        # alter a column in place, so only freshly created SQLite files allow a blank age.
        if is_postgres:
            for table_name in ("delegates", "pre_registrations"):
                if table_name not in existing_tables:
                    continue
                if any(
                    col["name"] == "age" and not col["nullable"]
                    for col in inspector.get_columns(table_name)
                ):
                    conn.execute(text(f"ALTER TABLE {table_name} ALTER COLUMN age DROP NOT NULL"))
                    logger.info("Schema migration: %s.age is now optional", table_name)

        # Pastors and working committee pay no registration fee.
        roles = ", ".join(f"'{r}'" for r in FEE_EXEMPT_ROLES)
        for table_name in ("delegates", "pre_registrations"):
            if table_name in existing_tables:
                conn.execute(
                    text(
                        f"UPDATE {table_name} SET amount_paid = 0 WHERE LOWER(TRIM(role)) IN ({roles}) "
                        "AND (amount_paid IS NULL OR amount_paid <> 0)"
                    )
                )


def get_db() -> Generator[Session, None, None]:
    """Yield a scoped SQLAlchemy database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
