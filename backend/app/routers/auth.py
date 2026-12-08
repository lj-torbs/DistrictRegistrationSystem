"""Health check and JWT authentication endpoints."""

import time
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.auth import create_access_token, get_current_user, verify_password
from app.database import get_db
from app.models import User
from app.schemas import AuthResponse, HealthOut, LoginRequest, UserOut, user_to_out

router = APIRouter(tags=["Health & Auth"])

# Simple in-memory brute-force throttle: 5 failures per 15 minutes per username and per client IP.
_MAX_FAILURES = 5
_WINDOW_SECONDS = 15 * 60
_failures: dict[str, list[float]] = defaultdict(list)


def _throttle_keys(request: Request, username: str) -> list[str]:
    fwd = request.headers.get("x-forwarded-for", "")
    ip = fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "?")
    return [f"u:{username}", f"ip:{ip}"]


def _recent(key: str) -> list[float]:
    cutoff = time.monotonic() - _WINDOW_SECONDS
    _failures[key] = [t for t in _failures[key] if t > cutoff]
    if not _failures[key]:
        _failures.pop(key, None)
        return []
    return _failures[key]


def reset_login_throttle() -> None:
    _failures.clear()


@router.get("/api/health", response_model=HealthOut)
def health_check(db: Session = Depends(get_db)) -> HealthOut:
    """Verify API and SQLite database connectivity."""
    try:
        db.execute(text("SELECT 1"))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database connection failed.",
        ) from exc
    return HealthOut(status="ok", database="connected")


@router.post("/api/auth/login", response_model=AuthResponse)
def login(request: Request, payload: LoginRequest, db: Session = Depends(get_db)) -> AuthResponse:
    """Authenticate an admin user and return a JWT bearer token."""
    email_norm = payload.email.strip().lower()
    keys = _throttle_keys(request, email_norm)
    if any(len(_recent(k)) >= _MAX_FAILURES for k in keys):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed sign-in attempts. Try again in 15 minutes.",
        )
    user = db.scalar(select(User).where(func.lower(User.email) == email_norm))
    if user is None or not verify_password(payload.password, user.password_hash):
        now = time.monotonic()
        for k in keys:
            _failures[k].append(now)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This officer account is deactivated. Contact an administrator.",
        )

    for k in keys:
        _failures.pop(k, None)
    token = create_access_token(user.id, user.email, is_admin=user.is_admin)
    return AuthResponse(
        access_token=token,
        token_type="bearer",
        user=user_to_out(user),
    )


@router.post("/api/auth/register", status_code=status.HTTP_403_FORBIDDEN)
def register() -> None:
    """Public registration is permanently disabled; officer accounts are managed by admins."""
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Public registration is disabled. Officer accounts are managed by administrators.",
    )


@router.get("/api/auth/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)) -> UserOut:
    """Return the currently authenticated user profile."""
    return user_to_out(current_user)


@router.post("/api/auth/complete-tutorial", response_model=UserOut)
def complete_tutorial(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> UserOut:
    """Mark the one-time system tutorial as completed for the current user."""
    if not current_user.has_completed_tutorial:
        current_user.has_completed_tutorial = True
        db.commit()
        db.refresh(current_user)
    return user_to_out(current_user)
