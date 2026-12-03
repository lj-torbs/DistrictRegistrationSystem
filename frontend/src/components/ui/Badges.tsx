import React from 'react';
import type { AgeCategory, DelegateRole, PreRegistrationStatus } from '../../types';
import { formatRoleLabel } from '../../utils/format';

export const AgeCategoryBadge: React.FC<{ category: AgeCategory | string }> = ({
  category,
}) => {
  const styles: Record<string, string> = {
    Children: 'bg-sky-50 text-sky-700 ring-sky-600/20',
    'Young Teens': 'bg-violet-50 text-violet-700 ring-violet-600/20',
    'Young People': 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
    Adults: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  };
  const cls = styles[category] || 'bg-slate-100 text-slate-700 ring-slate-500/20';

  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${cls}`}
    >
      {category}
    </span>
  );
};

export const RoleBadge: React.FC<{ role: DelegateRole | string }> = ({ role }) => {
  const styles: Record<string, string> = {
    delegate: 'bg-slate-100 text-slate-700 ring-slate-600/15',
    pastor: 'bg-amber-50 text-amber-800 ring-amber-600/25',
    driver: 'bg-blue-50 text-blue-700 ring-blue-600/20',
    guardian: 'bg-teal-50 text-teal-700 ring-teal-600/20',
    'working committee': 'bg-purple-50 text-purple-700 ring-purple-600/20',
  };
  const cls = styles[role] || 'bg-slate-100 text-slate-700 ring-slate-500/20';

  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${cls}`}
    >
      {formatRoleLabel(role)}
    </span>
  );
};

export const PkBadge: React.FC<{ isPk: boolean }> = ({ isPk }) => {
  if (isPk) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 ring-1 ring-inset ring-amber-600/25">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-600" />
        YES
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500 ring-1 ring-inset ring-slate-500/15">
      NO
    </span>
  );
};

export const StatusBadge: React.FC<{ status: PreRegistrationStatus | string }> = ({
  status,
}) => {
  const styles: Record<string, { wrap: string; dot: string; label: string }> = {
    pending: {
      wrap: 'bg-amber-50 text-amber-800 ring-amber-600/25',
      dot: 'bg-amber-500',
      label: 'Pending',
    },
    approved: {
      wrap: 'bg-emerald-50 text-emerald-800 ring-emerald-600/25',
      dot: 'bg-emerald-500',
      label: 'Approved',
    },
    rejected: {
      wrap: 'bg-rose-50 text-rose-800 ring-rose-600/25',
      dot: 'bg-rose-500',
      label: 'Rejected',
    },
  };
  const cfg = styles[status] || {
    wrap: 'bg-slate-100 text-slate-700 ring-slate-500/20',
    dot: 'bg-slate-400',
    label: status,
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${cfg.wrap}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
};

export const ZonePill: React.FC<{ zoneName: string }> = ({ zoneName }) => {
  const lower = zoneName.toLowerCase();
  let cls = 'bg-slate-100 text-slate-700 ring-slate-600/15';
  if (lower.includes('1')) cls = 'bg-blue-50 text-blue-700 ring-blue-600/20';
  else if (lower.includes('2')) cls = 'bg-emerald-50 text-emerald-700 ring-emerald-600/20';
  else if (lower.includes('3')) cls = 'bg-amber-50 text-amber-800 ring-amber-600/25';
  else if (lower.includes('4')) cls = 'bg-rose-50 text-rose-700 ring-rose-600/20';

  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${cls}`}
    >
      {zoneName}
    </span>
  );
};
