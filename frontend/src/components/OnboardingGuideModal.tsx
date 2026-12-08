import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  LayoutDashboard,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';

interface GuideStep {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  route: string;
  routeLabel: string;
  highlights: string[];
  tip: string;
}

const GUIDE_STEPS: GuideStep[] = [
  {
    title: 'Welcome to SIDLAK 2026',
    subtitle: 'NEMD Alliance Youth Convention Registration & Finance System',
    icon: <LayoutDashboard className="h-6 w-6 text-[#7a440b]" />,
    route: '/dashboard',
    routeLabel: 'Open Dashboard',
    highlights: [
      'Everything updates live across all officer devices — registration counts, pastors joined, church contributions, and cash balance.',
      'The Dashboard combines On-Site delegates, Approved Pre-Registrations, and Pending Pre-Registrations per Zone with zero double-counting.',
      'Check the Financial Summary card anytime for On-Site, Pre-Reg, Church Contributions, and Grand Total collections.',
    ],
    tip: 'You can replay this guide anytime by clicking the ? Guide button in the top bar.',
  },
  {
    title: 'Registering Walk-In & Group Delegates',
    subtitle: 'Fast church search, flexible fee overrides, and instant ID cards',
    icon: <UserPlus className="h-6 w-6 text-[#7a440b]" />,
    route: '/delegates/create',
    routeLabel: 'Go to Register Delegate',
    highlights: [
      'Use Individual mode (with live ID card preview) or Group Delegation mode for batch church entry.',
      'On-site fee auto-fills from Settings (₱750 default), and you can override Amount Paid + add a Fee Note for discounted ("hangyo") delegates.',
      'No receipt number is required for delegate registration — receipt numbers are only for Church Contributions.',
    ],
    tip: 'Download A7 PDF ID cards or the 3-sheet Excel workbook (delegates.xlsx) from the Delegates page.',
  },
  {
    title: 'Reviewing Online Pre-Registrations',
    subtitle: 'Verify GCash / Bank transaction references before approving',
    icon: <ClipboardCheck className="h-6 w-6 text-[#7a440b]" />,
    route: '/pre-registrations',
    routeLabel: 'Open Pre-Registrations',
    highlights: [
      'Registrants submit online at /pre-registration with a mandatory Reference / Bank Transaction # and payment proof.',
      'Click the proof thumbnail to inspect the GCash or bank receipt before clicking Approve.',
      'Approving converts the submission into a confirmed Delegate automatically without double-counting.',
    ],
    tip: 'You can also bulk-import Google Forms spreadsheets via CSV Import.',
  },
  {
    title: 'Church Contributions Checklist',
    subtitle: 'Track all 143 NEMD churches with Receipt Numbers',
    icon: <Building2 className="h-6 w-6 text-[#7a440b]" />,
    route: '/churches',
    routeLabel: 'Open Church Checklist',
    highlights: [
      'Filter churches by Zone, Circuit, Search, or Paid / Unpaid status.',
      'Marking a church Paid requires an OR / Receipt Number and includes 1-click presets for ₱700 (Established) and ₱500 (Church Plant).',
      'Paid church contributions flow automatically into Total Cash In and the Excel Church Contributions sheet.',
    ],
    tip: 'Use the progress bar at the top of Churches & Checklist to monitor district collection completion.',
  },
  {
    title: 'Expenses, Vouchers (Sukli) & Cash Flow',
    subtitle: 'Complete transparency for convention officers & Treasurer',
    icon: <Wallet className="h-6 w-6 text-[#7a440b]" />,
    route: '/expenses',
    routeLabel: 'Open Expenses & Cash Flow',
    highlights: [
      'Use the 3 clean tabs: Expense Vouchers, Budget Categories (9 convention categories), and Cash Flow Breakdown.',
      'When creating a voucher, select Prepared By and Approved By directly from registered Working Committee delegates and attach multiple receipt numbers.',
      'Click any Voucher # (e.g. V-2026-0001) to record Sukli (change returned) or print an A5 Landscape Voucher PDF.',
    ],
    tip: 'Cash Flow allows negative balances cleanly without blocking disbursements.',
  },
];

interface OnboardingGuideModalProps {
  open: boolean;
  userName?: string;
  isFirstTime?: boolean;
  onFinish: () => void;
}

export const OnboardingGuideModal: React.FC<OnboardingGuideModalProps> = ({
  open,
  userName,
  isFirstTime = false,
  onFinish,
}) => {
  const navigate = useNavigate();
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (open) {
      setStepIdx(0);
    }
  }, [open]);

  if (!open) return null;

  const step = GUIDE_STEPS[stepIdx];
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === GUIDE_STEPS.length - 1;

  const handleGoToRoute = () => {
    navigate(step.route);
    onFinish();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2d1b0a]/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="SIDLAK 2026 System Guide"
    >
      <div className="fi-card w-full max-w-xl overflow-hidden shadow-2xl">
        {/* Top Accent */}
        <div className="h-1.5 w-full bg-gradient-to-r from-[#8f4e0c] via-[#e59e1c] to-[#fef08a]" />

        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-amber-100 bg-[#fffdf7] px-6 py-4">
          <div className="flex items-center gap-3">
            <img
              src="/nemd-logo.png"
              alt="NEMD Alliance Youth"
              className="h-10 w-10 shrink-0 rounded-full object-contain"
            />
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-amber-800/75">
                {isFirstTime ? 'Officer Welcome Tour' : 'Quick System Guide'} · Step{' '}
                {stepIdx + 1} of {GUIDE_STEPS.length}
              </p>
              <h2 className="font-display text-lg font-extrabold text-[#5a3208]">
                {stepIdx === 0 && userName ? `Welcome, ${userName}!` : step.title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onFinish}
            className="rounded-lg p-1.5 text-stone-400 transition hover:bg-amber-100/70 hover:text-stone-700"
            aria-label="Close guide"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Step Progress Pills */}
        <div className="flex gap-1.5 bg-amber-50/40 px-6 py-2.5">
          {GUIDE_STEPS.map((item, idx) => (
            <button
              key={item.title}
              type="button"
              onClick={() => setStepIdx(idx)}
              className={`h-1.5 flex-1 rounded-full transition-all ${
                idx === stepIdx
                  ? 'bg-[#8f4e0c]'
                  : idx < stepIdx
                    ? 'bg-amber-400'
                    : 'bg-stone-200 hover:bg-amber-200'
              }`}
              aria-label={`Jump to step ${idx + 1}: ${item.title}`}
            />
          ))}
        </div>

        {/* Body */}
        <div className="space-y-4 px-6 py-5">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-50">
              {step.icon}
            </div>
            <div>
              <h3 className="text-base font-bold text-stone-900">{step.title}</h3>
              <p className="text-xs font-medium text-stone-500">{step.subtitle}</p>
            </div>
          </div>

          <ul className="space-y-2.5 rounded-xl border border-stone-100 bg-stone-50/60 p-4 text-sm text-stone-700">
            {step.highlights.map((line) => (
              <li key={line} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <span>{line}</span>
              </li>
            ))}
          </ul>

          <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-200/80 bg-amber-50/50 px-4 py-3 text-xs text-stone-600 sm:flex-row sm:items-center">
            <span>
              <strong className="text-amber-900">Tip:</strong> {step.tip}
            </span>
            <button
              type="button"
              onClick={handleGoToRoute}
              className="shrink-0 font-semibold text-[#7a440b] underline-offset-2 hover:underline"
            >
              {step.routeLabel} →
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-stone-100 bg-stone-50/70 px-6 py-3.5">
          <button
            type="button"
            onClick={onFinish}
            className="text-xs font-semibold text-stone-500 hover:text-stone-800"
          >
            {isFirstTime ? 'Skip Tour' : 'Close'}
          </button>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="fi-btn-secondary py-1.5 text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
            )}
            {isLast ? (
              <button
                type="button"
                onClick={onFinish}
                className="fi-btn-primary py-1.5 text-xs"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Got It, Let&apos;s Start
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.min(GUIDE_STEPS.length - 1, i + 1))}
                className="fi-btn-primary py-1.5 text-xs"
              >
                Next
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
