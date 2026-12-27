/** Roles that do not pay a registration fee (mirrors backend/app/fees.py). */
export const isFeeExempt = (role: string): boolean =>
  role === 'pastor' || role === 'working committee';
