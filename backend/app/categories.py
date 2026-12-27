"""Delegate registration categories and their age thresholds.

The convention organisers fixed these ranges; they overlap on purpose (a 19-year-old may be
Youth or College), so the registrant picks one and we only check that the age is plausible.
"""

from __future__ import annotations

from typing import NamedTuple


class CategoryRule(NamedTuple):
    key: str
    label: str
    min_age: int
    max_age: int | None  # None = no upper limit

    @property
    def range_text(self) -> str:
        if self.max_age is None:
            return f"{self.min_age}+ years old"
        return f"{self.min_age}–{self.max_age} years old"


CATEGORY_RULES: dict[str, CategoryRule] = {
    "youth": CategoryRule("youth", "Youth (Junior/Senior High School)", 12, 19),
    "college": CategoryRule("college", "College Students", 18, 24),
    "young_adult": CategoryRule("young_adult", "Single Young Adults / Young Professionals", 25, None),
    "pk": CategoryRule("pk", "Pastors' Kids (PKs)", 12, 39),
}

VALID_CATEGORIES = tuple(CATEGORY_RULES)

_ALIASES = {
    "youth": "youth",
    "college": "college",
    "college students": "college",
    "young adult": "young_adult",
    "young_adult": "young_adult",
    "young adults": "young_adult",
    "single young adult": "young_adult",
    "single young adults": "young_adult",
    "young professional": "young_adult",
    "young professionals": "young_adult",
    "pk": "pk",
    "pks": "pk",
    "pastors kid": "pk",
    "pastor's kid": "pk",
    "pastors' kids": "pk",
    "pastors kids": "pk",
}


def normalize_category(value: str | None) -> str | None:
    """Return the canonical category key, or None when blank. Raises ValueError if unknown."""
    if value is None or not str(value).strip():
        return None
    cleaned = " ".join(str(value).strip().lower().replace("’", "'").split())
    key = _ALIASES.get(cleaned) or (cleaned if cleaned in CATEGORY_RULES else None)
    if key is None:
        raise ValueError(
            f"Invalid category '{value}'. Must be one of: {', '.join(VALID_CATEGORIES)}"
        )
    return key


def validate_category_age(category: str | None, age: int | None) -> None:
    """Raise ValueError if the age falls outside the category's range."""
    if category is None or age is None:
        return
    rule = CATEGORY_RULES[category]
    if age < rule.min_age or (rule.max_age is not None and age > rule.max_age):
        raise ValueError(
            f"Age {age} is outside the {rule.label} range ({rule.range_text})."
        )


def reconcile_category(category: str | None, is_pk: bool) -> tuple[str | None, bool]:
    """Keep the PK flag and the PK category in step with each other."""
    if category == "pk":
        return category, True
    if is_pk and category is None:
        return "pk", True
    return category, is_pk


def resolve_category(raw: str | None, age: int, is_pk: bool) -> tuple[str | None, bool]:
    """Normalise a raw category, check it against the age, and sync the PK flag."""
    category = normalize_category(raw)
    validate_category_age(category, age)
    return reconcile_category(category, is_pk)
