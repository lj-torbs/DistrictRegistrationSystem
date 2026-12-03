import type { AgeCategory, DelegateRole } from '../types';

export function computeAgeCategory(age: number): AgeCategory {
  if (age < 12) return 'Children';
  if (age < 18) return 'Young Teens';
  if (age <= 30) return 'Young People';
  return 'Adults';
}

export function formatFullName(person: {
  first_name: string;
  middle_name?: string | null;
  last_name: string;
  suffix?: string | null;
}): string {
  const parts = [person.first_name];
  if (person.middle_name && person.middle_name.trim()) {
    parts.push(person.middle_name.trim());
  }
  parts.push(person.last_name);
  if (person.suffix && person.suffix.trim()) {
    parts.push(person.suffix.trim());
  }
  return parts.join(' ');
}

export function formatRoleLabel(role: DelegateRole | string): string {
  switch (role) {
    case 'delegate':
      return 'Delegate';
    case 'pastor':
      return 'Pastor';
    case 'driver':
      return 'Driver';
    case 'guardian':
      return 'Guardian';
    case 'working committee':
      return 'Working Committee';
    default:
      return role
        .split(' ')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
  }
}

export function formatCurrency(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return '—';
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    minimumFractionDigits: 2,
  }).format(amount);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
