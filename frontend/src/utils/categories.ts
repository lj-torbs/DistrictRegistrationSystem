/** Registration categories and the age thresholds the organisers set. Mirrors backend/app/categories.py. */

export type DelegateCategory = 'youth' | 'college' | 'young_adult' | 'pk';

export interface CategoryInfo {
  key: DelegateCategory;
  label: string;
  short: string;
  min: number;
  max: number | null;
}

export const CATEGORIES: CategoryInfo[] = [
  { key: 'youth', label: 'Youth (Junior/Senior High School)', short: 'Youth', min: 12, max: 19 },
  { key: 'college', label: 'College Students', short: 'College', min: 18, max: 24 },
  {
    key: 'young_adult',
    label: 'Single Young Adults / Young Professionals',
    short: 'Young Adult',
    min: 25,
    max: null,
  },
  { key: 'pk', label: "Pastors' Kids (PKs)", short: 'PK', min: 12, max: 39 },
];

export function categoryRangeText(c: CategoryInfo): string {
  return c.max === null ? `${c.min}+ years old` : `${c.min}–${c.max} years old`;
}

export function categoryInfo(key: string | null | undefined): CategoryInfo | undefined {
  return CATEGORIES.find((c) => c.key === key);
}

export function categoryShort(key: string | null | undefined): string {
  return categoryInfo(key)?.short ?? '';
}

/** True when the age fits the category (or either is unknown). */
export function ageFitsCategory(key: string | null | undefined, age: number | null): boolean {
  const c = categoryInfo(key);
  if (!c || age === null || Number.isNaN(age)) return true;
  return age >= c.min && (c.max === null || age <= c.max);
}

export function categoryAgeError(key: string | null | undefined, age: number | null): string | null {
  const c = categoryInfo(key);
  if (!c || ageFitsCategory(key, age)) return null;
  return `Age ${age} is outside the ${c.short} range (${categoryRangeText(c)}).`;
}

export function categoryOptions(): { value: string; label: string; sublabel?: string }[] {
  return [
    { value: '', label: 'No category' },
    ...CATEGORIES.map((c) => ({ value: c.key, label: c.short, sublabel: categoryRangeText(c) })),
  ];
}
