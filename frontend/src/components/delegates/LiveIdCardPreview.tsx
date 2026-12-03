import React from 'react';
import { CheckCircle2, Circle } from 'lucide-react';
import type { DelegateRole } from '../../types';
import { formatRoleLabel } from '../../utils/format';

interface LiveIdCardPreviewProps {
  firstName: string;
  middleName: string;
  lastName: string;
  suffix: string;
  nickname: string;
  age: string;
  role: DelegateRole;
  isPk: boolean;
  concerns: string;
  zoneName: string;
  circuitName: string;
  churchName: string;
  orgReady: boolean;
}

export const LiveIdCardPreview: React.FC<LiveIdCardPreviewProps> = ({
  firstName,
  middleName,
  lastName,
  suffix,
  nickname,
  age,
  role,
  isPk,
  zoneName,
  circuitName,
  churchName,
  orgReady,
}) => {
  const parsedAge = Number(age);
  const validAge = Boolean(age) && parsedAge >= 1 && parsedAge <= 120;
  const hasName = Boolean(firstName.trim() && lastName.trim());

  const fullName = [
    firstName.trim(),
    middleName.trim(),
    lastName.trim(),
    suffix.trim(),
  ]
    .filter(Boolean)
    .join(' ');

  const displayNickname = nickname.trim() || firstName.trim() || 'Name';

  const checks = [
    { label: 'Church & district assigned', ok: orgReady },
    { label: 'First & last name entered', ok: hasName },
    { label: 'Valid age provided', ok: validAge },
  ];

  return (
    <div className="space-y-4">
      {/* Simple Bold ID Preview — matches printable A7 PDF 1:1 */}
      <div className="fi-card overflow-hidden p-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
            ID Card Preview
          </span>
          <span className="text-[11px] font-medium text-stone-400">A7 Print</span>
        </div>

        {/* Clean A7 Card (aspect-[74/105]) — Large Name, Tight Spacing, No ID Number */}
        <div className="mx-auto flex aspect-[74/105] max-w-[270px] flex-col overflow-hidden rounded-xl border border-amber-200/90 bg-white shadow-md">
          {/* Official SIDLAK 2026 Banner Header */}
          <div className="relative shrink-0">
            <img
              src="/sidlak-2026-banner.jpg"
              alt="SIDLAK 2026"
              className="w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-x-0 top-1.5 flex justify-center">
              <div className="h-1.5 w-9 rounded-full bg-white/80 shadow-sm" />
            </div>
            <div className="h-[3px] w-full bg-[#e0961a]" />
          </div>

          {/* Center Hero Name & Role — Tight, Bold, Balanced */}
          <div className="flex flex-1 flex-col items-center justify-center px-4 py-3 text-center">
            <p
              className={`w-full truncate text-4xl font-extrabold leading-none tracking-tight ${
                nickname.trim() || firstName.trim()
                  ? 'text-[#2d1b0a]'
                  : 'text-stone-300'
              }`}
            >
              {displayNickname}
            </p>
            <p
              className={`mt-2 w-full line-clamp-2 text-sm font-semibold leading-snug ${
                fullName ? 'text-stone-600' : 'text-stone-300'
              }`}
            >
              {fullName || 'Full Name'}
            </p>
            <p className="mt-2.5 text-xs font-bold uppercase tracking-[0.16em] text-[#b5670d]">
              {formatRoleLabel(role)}
              {isPk ? '  ·  PK' : ''}
            </p>
          </div>

          {/* Tight Bottom Church, Zone & Circuit Block */}
          <div className="shrink-0 px-4 pb-3 text-center">
            <div className="mx-auto mb-2.5 h-px w-5/6 bg-amber-300/70" />
            <p
              className={`line-clamp-2 text-sm font-bold leading-tight ${
                churchName ? 'text-[#2d1b0a]' : 'text-stone-300'
              }`}
            >
              {churchName || 'Local Church'}
            </p>
            {zoneName && (
              <p className="mt-1 text-[11px] font-bold uppercase tracking-wider text-[#b5670d]">
                {zoneName}
              </p>
            )}
            <p className="mt-0.5 line-clamp-2 text-[11px] leading-tight text-stone-500">
              {circuitName || 'Circuit / Cluster'}
            </p>
          </div>

          {/* Subtle Bottom Bronze Footer */}
          <div className="shrink-0 bg-[#5c3208] py-1.5 text-center text-[9px] font-semibold uppercase tracking-[0.16em] text-amber-100">
            NEMD Youth Convention 2026
          </div>
        </div>
      </div>

      {/* Minimal Readiness Checklist */}
      <div className="fi-card p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
          Readiness
        </h3>
        <ul className="mt-2.5 space-y-2">
          {checks.map((c) => (
            <li key={c.label} className="flex items-center gap-2 text-xs">
              {c.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-stone-300" />
              )}
              <span className={c.ok ? 'font-medium text-stone-700' : 'text-stone-400'}>
                {c.label}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
