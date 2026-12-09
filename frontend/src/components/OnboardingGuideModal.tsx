import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';

interface GuideStep {
  title: string;
  subtitle: string;
  route: string;
  routeLabel: string;
  highlights: string[];
  tip: string;
}

const GUIDE_STEPS: GuideStep[] = [
  {
    title: 'Welcome to SIDLAK 2026',
    subtitle: 'NEMD Alliance Youth Convention Registration & Finance System',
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
    route: '/churches',
    routeLabel: 'Open Church Checklist',
    highlights: [
      'Filter churches by Zone, Circuit, Search, or Paid / Unpaid status.',
      'Marking a church Paid requires an OR / Receipt Number and includes 1-click presets for ₱1,000 (Established) and ₱500 (Church Plant).',
      'Paid church contributions flow automatically into Total Cash In and the Excel Church Contributions sheet.',
    ],
    tip: 'Use the progress bar at the top of Churches & Checklist to monitor district collection completion.',
  },
  {
    title: 'Expenses, Vouchers (Sukli) & Cash Flow',
    subtitle: 'Complete transparency for convention officers & Treasurer',
    route: '/expenses',
    routeLabel: 'Open Expenses & Cash Flow',
    highlights: [
      'Use the 4 clean tabs: Expense Vouchers, Budget Categories (9 convention categories), Additional Funds (Tithes, Merch, Love Gifts), and Cash Flow Breakdown.',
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
    if (open) setStepIdx(0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onFinish();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onFinish]);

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
      aria-labelledby="guide-title"
    >
      <div className="fi-card flex max-h-[calc(100vh-2rem)] w-full max-w-lg flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between gap-4 px-7 pt-6">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Guide steps">
            {GUIDE_STEPS.map((item, idx) => (
              <button
                key={item.title}
                type="button"
                role="tab"
                aria-selected={idx === stepIdx}
                onClick={() => setStepIdx(idx)}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  idx === stepIdx
                    ? 'w-7 bg-[#a85f0c]'
                    : idx < stepIdx
                      ? 'w-1.5 bg-amber-400'
                      : 'w-1.5 bg-stone-300 hover:bg-amber-300'
                }`}
                aria-label={`Step ${idx + 1}: ${item.title}`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={onFinish}
            className="-mr-1.5 rounded-lg p-1.5 text-stone-400 transition hover:bg-amber-100/70 hover:text-stone-700"
            aria-label="Close guide"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div key={stepIdx} className="page-enter min-h-0 flex-1 overflow-y-auto px-7 pb-2 pt-5">
          <h2
            id="guide-title"
            className="font-display text-2xl font-extrabold leading-tight text-[#5a3208] text-balance"
          >
            {stepIdx === 0 && userName ? `Welcome, ${userName}` : step.title}
          </h2>
          <p className="mt-1.5 text-sm text-stone-500">{step.subtitle}</p>

          <ul className="mt-5 divide-y divide-amber-100/80 border-y border-amber-100/80">
            {step.highlights.map((line) => (
              <li key={line} className="py-3 text-[15px] leading-relaxed text-stone-700">
                {line}
              </li>
            ))}
          </ul>

          <p className="mt-4 text-sm leading-relaxed text-stone-500">{step.tip}</p>
          <button
            type="button"
            onClick={handleGoToRoute}
            className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-[#7a440b] underline-offset-4 hover:underline"
          >
            {step.routeLabel}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 px-7 pb-6 pt-5">
          <button
            type="button"
            onClick={onFinish}
            className="text-sm font-medium text-stone-500 hover:text-stone-800"
          >
            {isFirstTime ? 'Skip tour' : 'Close'}
          </button>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="fi-btn-secondary py-2 text-sm"
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>
            )}
            {isLast ? (
              <button type="button" onClick={onFinish} className="fi-btn-primary py-2 text-sm">
                Start working
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.min(GUIDE_STEPS.length - 1, i + 1))}
                className="fi-btn-primary py-2 text-sm"
              >
                Next
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
