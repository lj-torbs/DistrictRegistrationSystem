"""Roles that do not pay a registration fee."""

FEE_EXEMPT_ROLES = ("pastor", "working committee")


def is_fee_exempt(role: str | None) -> bool:
    return (role or "").strip().lower() in FEE_EXEMPT_ROLES
