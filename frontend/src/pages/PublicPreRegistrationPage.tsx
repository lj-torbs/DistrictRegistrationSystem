import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  ImagePlus,
  Receipt,
  RotateCcw,
  Send,
  User,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { DelegateRole, EventSettings, PreRegistration } from '../types';
import { DELEGATE_ROLES } from '../types';
import { OrgCascadeSelect, type OrgSelectionMeta } from '../components/ui/OrgCascadeSelect';
import { CustomSelect } from '../components/ui/CustomSelect';
import {
  computeAgeCategory,
  formatCurrency,
  formatFullName,
  formatRoleLabel,
} from '../utils/format';

type WizardStep = 1 | 2 | 3 | 4;

const STEP_ITEMS: { id: WizardStep; title: string; short: string; mobileOnly?: boolean }[] = [
  { id: 1, title: 'Church & District', short: 'Church' },
  { id: 2, title: 'Personal Details', short: 'Details' },
  { id: 3, title: 'Payment & Proof', short: 'Payment' },
  { id: 4, title: 'Receipt Summary', short: 'Summary', mobileOnly: true },
];

export const PublicPreRegistrationPage: React.FC = () => {
  const [step, setStep] = useState<WizardStep>(1);

  const [org, setOrg] = useState({ zoneId: '', circuitId: '', churchId: '' });
  const [orgMeta, setOrgMeta] = useState<OrgSelectionMeta>({
    zoneName: '',
    circuitName: '',
    churchName: '',
  });
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [suffix, setSuffix] = useState('');
  const [nickname, setNickname] = useState('');
  const [age, setAge] = useState('');
  const [role, setRole] = useState<DelegateRole>('delegate');
  const [isPk, setIsPk] = useState(false);
  const [concerns, setConcerns] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [eventSettings, setEventSettings] = useState<EventSettings | null>(null);
  const [amountPaid, setAmountPaid] = useState('720');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<PreRegistration | null>(null);

  useEffect(() => {
    api.public
      .getSettings()
      .then((s) => {
        setEventSettings(s);
        setAmountPaid(String(s.pre_reg_fee));
      })
      .catch(() => {});
  }, []);

  const preRegFee = eventSettings?.pre_reg_fee ?? 720;
  const onsiteFee = eventSettings?.onsite_fee ?? 750;
  const eventName = eventSettings?.event_name || 'SIDLAK 2026';
  const eventTagline =
    eventSettings?.event_tagline || "Radiating Christ's Light in Every Season";

  const handleFileSelect = (file: File | null) => {
    if (proofPreviewUrl) {
      URL.revokeObjectURL(proofPreviewUrl);
    }
    if (!file) {
      setProofFile(null);
      setProofPreviewUrl(null);
      return;
    }
    if (!file.type.startsWith('image/')) {
      setError('Please upload an image file (PNG, JPG, WEBP) for your GCash screenshot.');
      return;
    }
    setError(null);
    setProofFile(file);
    setProofPreviewUrl(URL.createObjectURL(file));
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0] || null;
    handleFileSelect(file);
  };

  const resetForm = () => {
    setStep(1);
    setOrg({ zoneId: '', circuitId: '', churchId: '' });
    setOrgMeta({ zoneName: '', circuitName: '', churchName: '' });
    setFirstName('');
    setLastName('');
    setMiddleName('');
    setSuffix('');
    setNickname('');
    setAge('');
    setRole('delegate');
    setIsPk(false);
    setConcerns('');
    setContactNumber('');
    setAmountPaid(String(eventSettings?.pre_reg_fee ?? 720));
    setReferenceNumber('');
    handleFileSelect(null);
    setError(null);
    setSubmitted(null);
  };

  const validateStep1 = (): boolean => {
    if (!org.zoneId || !org.circuitId || !org.churchId) {
      setError('Please select your Zone, Circuit, and Local Church before continuing.');
      return false;
    }
    return true;
  };

  const validateStep2 = (): boolean => {
    if (!firstName.trim()) {
      setError('Please enter your First Name.');
      return false;
    }
    if (!lastName.trim()) {
      setError('Please enter your Last Name.');
      return false;
    }
    const parsedAge = Number(age);
    if (!age.trim() || !Number.isFinite(parsedAge) || parsedAge < 1 || parsedAge > 120) {
      setError('Please enter a valid Age (1 to 120).');
      return false;
    }
    return true;
  };

  const validateStep3 = (): boolean => {
    if (!referenceNumber.trim()) {
      setError('Please enter your GCash Reference Number or Bank Transaction #.');
      return false;
    }
    if (amountPaid !== '' && (!Number.isFinite(Number(amountPaid)) || Number(amountPaid) < 0)) {
      setError('Please enter a valid Amount Paid.');
      return false;
    }
    return true;
  };

  const goToStep = (target: WizardStep) => {
    setError(null);
    if (target > step) {
      if (step === 1 && !validateStep1()) return;
      if (step === 2 && !validateStep2()) return;
      if (step === 3 && !validateStep3()) return;
    }
    setStep(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNext = () => {
    setError(null);
    if (step === 1) {
      if (!validateStep1()) return;
      setStep(2);
    } else if (step === 2) {
      if (!validateStep2()) return;
      setStep(3);
    } else if (step === 3) {
      if (!validateStep3()) return;
      setStep(4);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBack = () => {
    setError(null);
    if (step > 1) {
      setStep((prev) => (prev - 1) as WizardStep);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const submitRegistration = async () => {
    setError(null);
    if (!validateStep1() || !validateStep2() || !validateStep3()) {
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('first_name', firstName.trim());
      fd.append('last_name', lastName.trim());
      if (middleName.trim()) fd.append('middle_name', middleName.trim());
      if (suffix.trim()) fd.append('suffix', suffix.trim());
      if (nickname.trim()) fd.append('nickname', nickname.trim());
      fd.append('age', String(Number(age)));
      fd.append('role', role);
      fd.append('is_pk', String(isPk));
      fd.append('concerns', concerns.trim() || 'NA');
      if (contactNumber.trim()) fd.append('contact_number', contactNumber.trim());
      if (amountPaid !== '') fd.append('amount_paid', String(Number(amountPaid)));
      if (referenceNumber.trim()) fd.append('reference_number', referenceNumber.trim());
      fd.append('zone_id', org.zoneId);
      fd.append('circuit_id', org.circuitId);
      fd.append('church_id', org.churchId);
      if (proofFile) {
        fd.append('proof_of_payment', proofFile);
      }

      const created = await api.public.createPreRegistration(fd);
      setSubmitted(created);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Unable to submit pre-registration. Please check your entries and try again.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 1 || step === 2) {
      handleNext();
      return;
    }
    await submitRegistration();
  };

  const previewFullName =
    firstName.trim() || lastName.trim()
      ? [firstName.trim(), middleName.trim(), lastName.trim(), suffix.trim()]
          .filter(Boolean)
          .join(' ')
      : 'Delegate Name';

  const parsedAgeNum = Number(age);
  const hasValidAge = Boolean(age.trim() && Number.isFinite(parsedAgeNum) && parsedAgeNum > 0);
  const parsedAmountNum = amountPaid !== '' && Number.isFinite(Number(amountPaid))
    ? Number(amountPaid)
    : preRegFee;

  const renderReceiptSummary = (isMobileReview = false) => (
    <div className="overflow-hidden rounded-2xl border border-amber-300/80 bg-white shadow-md shadow-amber-900/5">
      {/* Receipt Header */}
      <div className="border-b border-amber-200/70 bg-gradient-to-r from-[#5a3006] via-[#87490b] to-[#b86910] px-5 py-4 text-white">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-amber-200" />
            <span className="text-xs font-bold uppercase tracking-wider text-amber-100">
              {isMobileReview ? 'Final Receipt Review' : 'Live Receipt Summary'}
            </span>
          </div>
          <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-50">
            Pre-Reg
          </span>
        </div>
        <p className="mt-1.5 font-display text-lg font-extrabold tracking-wide">
          {eventName}
        </p>
      </div>

      {/* Receipt Body */}
      <div className="space-y-4 p-5 text-sm">
        {/* Delegate */}
        <div className="border-b border-dashed border-stone-200 pb-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
            Delegate
          </p>
          <p
            className={`mt-0.5 text-base font-bold ${
              firstName.trim() || lastName.trim() ? 'text-stone-900' : 'italic text-stone-400'
            }`}
          >
            {previewFullName}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-stone-600">
            <span className="rounded-md bg-amber-50 px-2 py-0.5 font-semibold text-[#7a440b]">
              {formatRoleLabel(role)}
            </span>
            {isPk && (
              <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                PK
              </span>
            )}
            {hasValidAge && (
              <span className="rounded-md bg-stone-100 px-2 py-0.5 font-medium text-stone-700">
                {parsedAgeNum} yrs ({computeAgeCategory(parsedAgeNum)})
              </span>
            )}
            {nickname.trim() && (
              <span className="text-stone-500">ID: &ldquo;{nickname.trim()}&rdquo;</span>
            )}
          </div>
        </div>

        {/* Church Assignment */}
        <div className="border-b border-dashed border-stone-200 pb-3.5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              Church Assignment
            </p>
            {isMobileReview && (
              <button
                type="button"
                onClick={() => goToStep(1)}
                className="text-xs font-semibold text-amber-700 hover:underline"
              >
                Edit
              </button>
            )}
          </div>
          {orgMeta.churchName ? (
            <>
              <p className="mt-0.5 font-semibold text-stone-900">{orgMeta.churchName}</p>
              <p className="text-xs text-stone-500">
                {[orgMeta.zoneName, orgMeta.circuitName].filter(Boolean).join(' • ')}
              </p>
            </>
          ) : (
            <p className="mt-0.5 text-xs italic text-stone-400">
              Select Zone, Circuit &amp; Church in Step 1
            </p>
          )}
        </div>

        {/* Payment & Contact */}
        <div className="space-y-2 border-b border-dashed border-stone-200 pb-3.5 text-xs">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              Payment Details
            </p>
            {isMobileReview && (
              <button
                type="button"
                onClick={() => goToStep(3)}
                className="text-xs font-semibold text-amber-700 hover:underline"
              >
                Edit
              </button>
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-stone-500">Reference #</span>
            <span
              className={`font-mono font-semibold ${
                referenceNumber.trim() ? 'text-stone-900' : 'italic text-stone-400'
              }`}
            >
              {referenceNumber.trim() || 'Pending input'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-stone-500">Contact #</span>
            <span className="font-medium text-stone-700">
              {contactNumber.trim() || '—'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-stone-500">Screenshot Proof</span>
            {proofFile ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                <Check className="h-3 w-3" />
                Attached
              </span>
            ) : (
              <span className="text-stone-400">Not attached</span>
            )}
          </div>
          {concerns.trim() && (
            <div className="flex items-start justify-between gap-2 pt-0.5">
              <span className="shrink-0 text-stone-500">Concerns</span>
              <span className="text-right text-stone-700">{concerns.trim()}</span>
            </div>
          )}
        </div>

        {/* Totals */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-stone-500">
            <span>Pre-Registration Rate</span>
            <span className="tabular-nums">{formatCurrency(preRegFee)}</span>
          </div>
          <div className="flex items-center justify-between text-xs text-stone-400">
            <span>On-Site Rate</span>
            <span className="line-through tabular-nums">{formatCurrency(onsiteFee)}</span>
          </div>
          <div className="flex items-baseline justify-between border-t border-amber-100 pt-2">
            <span className="text-sm font-bold text-stone-900">Amount Paid</span>
            <span className="font-display text-2xl font-extrabold tabular-nums text-[#5a3208]">
              {formatCurrency(parsedAmountNum)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      {/* Radiant Top Accent Ribbon */}
      <div className="h-1 w-full bg-gradient-to-r from-[#8f4e0c] via-[#e59e1c] to-[#fef08a]" />

      {/* Top Navbar */}
      <header className="sticky top-0 z-20 border-b border-amber-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/nemd-logo.png"
              alt="NEMD Alliance Youth Official Logo"
              className="h-9 w-9 shrink-0 rounded-full object-contain drop-shadow-sm"
            />
            <div>
              <span className="font-display text-base font-extrabold tracking-wide text-[#5a3208]">
                {eventName}
              </span>
              <div className="text-[11px] font-medium text-amber-900/70">
                NEMD Alliance Youth • Online Pre-Registration
              </div>
            </div>
          </div>

          <div className="hidden items-center gap-2 rounded-full border border-amber-200 bg-amber-50/80 px-3 py-1 text-xs font-semibold text-[#5a3208] sm:inline-flex">
            <span>Pre-Reg Fee:</span>
            <span className="font-bold tabular-nums">{formatCurrency(preRegFee)}</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-5 sm:px-6 sm:py-7">
        {submitted ? (
          /* Success Screen */
          <div className="mx-auto max-w-2xl">
            <div className="fi-card overflow-hidden">
              <div className="bg-gradient-to-r from-[#5a3006] via-[#87490b] to-[#b86910] px-6 py-8 text-center text-white sm:px-8">
                <div className="mx-auto mb-3 flex items-center justify-center gap-3">
                  <img
                    src="/nemd-logo.png"
                    alt="NEMD Alliance Youth"
                    className="h-14 w-14 rounded-full bg-white/95 p-0.5 shadow-md"
                  />
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/90 shadow-md">
                    <CheckCircle2 className="h-7 w-7 text-white" />
                  </div>
                </div>
                <h1 className="font-display text-2xl font-extrabold tracking-wide">
                  Pre-Registration Submitted!
                </h1>
                <p className="mt-1.5 text-sm text-amber-100/95">
                  Thank you for registering for {eventName}. Our NEMD registration team will review and verify your submission.
                </p>
              </div>

              <div className="p-6 sm:p-8">
                <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-5 sm:grid-cols-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Delegate Name
                    </p>
                    <p className="mt-0.5 text-base font-bold text-slate-900">
                      {formatFullName(submitted)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Status
                    </p>
                    <span className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-600" />
                      Pending Verification
                    </span>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Church
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-800">
                      {submitted.church_name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {submitted.zone_name} • {submitted.circuit_name}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Payment Reference
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-800">
                      {submitted.reference_number || 'Not provided'}
                    </p>
                    {submitted.amount_paid !== null && (
                      <p className="text-xs text-slate-500">
                        Amount: {formatCurrency(submitted.amount_paid)}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={resetForm}
                    className="fi-btn-primary px-5 py-2.5"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Submit Another Pre-Registration
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Multi-Step Pre-Registration Wizard */
          <div className="space-y-5">
            {/* Compact Hero Header */}
            <div className="overflow-hidden rounded-2xl border border-amber-300/80 bg-white shadow-md shadow-amber-900/10">
              <div className="flex flex-col justify-between gap-3 bg-gradient-to-r from-[#5a3006] via-[#87490b] to-[#b86910] px-5 py-4 text-white sm:flex-row sm:items-center sm:px-7">
                <div className="flex items-center gap-3.5">
                  <img
                    src="/nemd-logo.png"
                    alt="NEMD Alliance Youth"
                    className="h-11 w-11 shrink-0 rounded-full bg-white/95 p-0.5 shadow"
                  />
                  <div>
                    <h1 className="font-display text-lg font-extrabold tracking-wide sm:text-xl">
                      Delegate Pre-Registration
                    </h1>
                    <p className="text-xs text-amber-100/90">
                      {eventName} — {eventTagline}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-white/10 px-3.5 py-2 backdrop-blur-sm sm:block sm:text-right">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-100">
                    Pre-Reg Rate
                  </span>
                  <div className="text-lg font-extrabold tabular-nums text-white">
                    {formatCurrency(preRegFee)}
                  </div>
                </div>
              </div>

              {/* Stepper Bar */}
              <div className="border-t border-amber-200/70 bg-[#fffdf7] px-4 py-3 sm:px-6">
                <ol className="flex items-center justify-between gap-2">
                  {STEP_ITEMS.map((item, idx) => {
                    const isActive = step === item.id;
                    const isCompleted = step > item.id;
                    return (
                      <li
                        key={item.id}
                        className={`flex flex-1 items-center gap-2 ${
                          item.mobileOnly ? 'lg:hidden' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (item.id <= step) goToStep(item.id);
                          }}
                          disabled={item.id > step}
                          className={`flex items-center gap-2 rounded-lg px-2 py-1 text-left transition ${
                            item.id <= step ? 'cursor-pointer' : 'cursor-default opacity-60'
                          }`}
                        >
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition ${
                              isCompleted
                                ? 'bg-emerald-600 text-white'
                                : isActive
                                  ? 'bg-[#8f4e0c] text-white ring-4 ring-amber-200/70'
                                  : 'border border-stone-300 bg-white text-stone-500'
                            }`}
                          >
                            {isCompleted ? <Check className="h-3.5 w-3.5" /> : item.id}
                          </span>
                          <span
                            className={`text-xs font-semibold sm:text-sm ${
                              isActive
                                ? 'text-[#5a3208]'
                                : isCompleted
                                  ? 'text-emerald-700'
                                  : 'text-stone-500'
                            }`}
                          >
                            <span className="hidden sm:inline">{item.title}</span>
                            <span className="sm:hidden">{item.short}</span>
                          </span>
                        </button>
                        {idx < STEP_ITEMS.length - 1 && (
                          <div
                            className={`hidden h-0.5 flex-1 rounded-full sm:block ${
                              item.id === 3 ? 'lg:hidden' : ''
                            } ${isCompleted ? 'bg-emerald-400' : 'bg-stone-200'}`}
                          />
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 shadow-sm">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                <span>{error}</span>
              </div>
            )}

            {/* Main 2-Column Layout (Wizard Left + Live Receipt Desktop Right) */}
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
              <form onSubmit={handleFormSubmit} className="space-y-5 lg:col-span-7">
                {/* Step 1: Church & District */}
                {step === 1 && (
                  <div className="fi-card p-5 sm:p-6">
                    <div className="mb-4 flex items-center gap-2.5 border-b border-slate-100 pb-3.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                        <Building2 className="h-5 w-5" />
                      </div>
                      <div>
                        <h2 className="text-base font-bold text-slate-900">
                          Step 1: Church &amp; District
                        </h2>
                        <p className="text-xs text-slate-500">
                          Select your Zone, Circuit/Cluster, and Local Church
                        </p>
                      </div>
                    </div>

                    <OrgCascadeSelect
                      mode="public"
                      zoneId={org.zoneId}
                      circuitId={org.circuitId}
                      churchId={org.churchId}
                      onChange={(next) => {
                        setOrg(next);
                        if (error) setError(null);
                      }}
                      onMetaChange={setOrgMeta}
                      enableQuickSearch
                      showZonePills
                      required
                    />
                  </div>
                )}

                {/* Step 2: Personal Information */}
                {step === 2 && (
                  <div className="fi-card p-5 sm:p-6">
                    <div className="mb-4 flex items-center gap-2.5 border-b border-slate-100 pb-3.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                        <User className="h-5 w-5" />
                      </div>
                      <div>
                        <h2 className="text-base font-bold text-slate-900">
                          Step 2: Personal Information
                        </h2>
                        <p className="text-xs text-slate-500">
                          Enter details as they should appear on your event ID card
                        </p>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label className="fi-label">
                            First Name <span className="text-rose-500">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="Juan"
                            className="fi-input"
                            value={firstName}
                            onChange={(e) => setFirstName(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="fi-label">
                            Last Name <span className="text-rose-500">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="Dela Cruz"
                            className="fi-input"
                            value={lastName}
                            onChange={(e) => setLastName(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <div>
                          <label className="fi-label">Middle Name</label>
                          <input
                            type="text"
                            placeholder="Santos"
                            className="fi-input"
                            value={middleName}
                            onChange={(e) => setMiddleName(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="fi-label">Suffix</label>
                          <input
                            type="text"
                            placeholder="Jr., Sr., III"
                            className="fi-input"
                            value={suffix}
                            onChange={(e) => setSuffix(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="fi-label">Nickname (ID badge)</label>
                          <input
                            type="text"
                            placeholder="Juan"
                            className="fi-input"
                            value={nickname}
                            onChange={(e) => setNickname(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <div>
                          <label className="fi-label">
                            Age <span className="text-rose-500">*</span>
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={1}
                              max={120}
                              required
                              placeholder="19"
                              className="fi-input"
                              value={age}
                              onChange={(e) => setAge(e.target.value)}
                            />
                            {hasValidAge && (
                              <span className="shrink-0 text-xs font-medium text-stone-500">
                                {computeAgeCategory(parsedAgeNum)}
                              </span>
                            )}
                          </div>
                        </div>

                        <div>
                          <label className="fi-label">Role</label>
                          <CustomSelect
                            value={role}
                            onChange={(val) => setRole(val as DelegateRole)}
                            options={DELEGATE_ROLES.map((r) => ({
                              value: r.value,
                              label: r.label,
                            }))}
                            ariaLabel="Role"
                          />
                        </div>

                        <div className="flex items-end pb-1">
                          <label className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-amber-50/50">
                            <input
                              type="checkbox"
                              checked={isPk}
                              onChange={(e) => setIsPk(e.target.checked)}
                              className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                            />
                            Pastor&apos;s Kid (PK)
                          </label>
                        </div>
                      </div>

                      <div>
                        <label className="fi-label">Medical / Dietary Concerns</label>
                        <input
                          type="text"
                          placeholder="Allergies, medical notes, or leave blank if none"
                          className="fi-input"
                          value={concerns}
                          onChange={(e) => setConcerns(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Step 3: Contact & GCash / Bank Payment */}
                {step === 3 && (
                  <div className="fi-card p-5 sm:p-6">
                    <div className="mb-4 flex items-center gap-2.5 border-b border-slate-100 pb-3.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                        <CreditCard className="h-5 w-5" />
                      </div>
                      <div>
                        <h2 className="text-base font-bold text-slate-900">
                          Step 3: Contact &amp; GCash / Bank Payment
                        </h2>
                        <p className="text-xs text-slate-500">
                          Enter your GCash / bank reference # and upload a payment screenshot
                        </p>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label className="fi-label">Contact Number</label>
                          <input
                            type="text"
                            placeholder="0917 123 4567"
                            className="fi-input"
                            value={contactNumber}
                            onChange={(e) => setContactNumber(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="fi-label">
                            Amount Paid (PHP) — Fee: {formatCurrency(preRegFee)}
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            placeholder={String(preRegFee)}
                            className="fi-input tabular-nums"
                            value={amountPaid}
                            onChange={(e) => setAmountPaid(e.target.value)}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="fi-label">
                          GCash / Bank Transaction Reference # <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. 9012345678901 or Bank Ref #"
                          className="fi-input"
                          value={referenceNumber}
                          onChange={(e) => setReferenceNumber(e.target.value)}
                        />
                      </div>

                      {/* Drag-and-drop Image Upload */}
                      <div>
                        <label className="fi-label">GCash Payment Screenshot</label>
                        {proofPreviewUrl ? (
                          <div className="relative flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row">
                            <img
                              src={proofPreviewUrl}
                              alt="Payment proof preview"
                              className="h-28 w-28 rounded-lg border border-slate-200 bg-white object-cover shadow-sm"
                            />
                            <div className="min-w-0 flex-1 text-center sm:text-left">
                              <p className="truncate text-sm font-semibold text-slate-900">
                                {proofFile?.name}
                              </p>
                              <p className="mt-0.5 text-xs text-slate-500">
                                {proofFile ? `${(proofFile.size / 1024).toFixed(1)} KB` : ''}
                              </p>
                              <button
                                type="button"
                                onClick={() => handleFileSelect(null)}
                                className="mt-2.5 inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
                              >
                                <X className="h-3.5 w-3.5" />
                                Remove Image
                              </button>
                            </div>
                          </div>
                        ) : (
                          <label
                            onDragOver={(e) => {
                              e.preventDefault();
                              setDragActive(true);
                            }}
                            onDragLeave={() => setDragActive(false)}
                            onDrop={handleDrop}
                            className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-6 text-center transition ${
                              dragActive
                                ? 'border-amber-500 bg-amber-50/70'
                                : 'border-slate-300 bg-slate-50/70 hover:border-amber-400 hover:bg-amber-50/30'
                            }`}
                          >
                            <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100/80 text-amber-700">
                              <ImagePlus className="h-5 w-5" />
                            </div>
                            <p className="text-sm font-semibold text-slate-700">
                              Drag &amp; drop screenshot here, or{' '}
                              <span className="text-amber-600 underline">browse</span>
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              PNG, JPG, or WEBP up to 10MB
                            </p>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
                            />
                          </label>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Step 4 (Mobile Finalize Summary before submission) */}
                {step === 4 && (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-[#5a3208]">
                      <FileCheck2 className="h-4 w-4 shrink-0 text-amber-700" />
                      <span>
                        Please review your receipt summary below before finalizing your pre-registration.
                      </span>
                    </div>
                    {renderReceiptSummary(true)}
                  </div>
                )}

                {/* Wizard Footer Navigation */}
                <div className="flex items-center justify-between gap-3 pt-1">
                  {step > 1 ? (
                    <button
                      type="button"
                      onClick={handleBack}
                      disabled={submitting}
                      className="fi-btn-secondary px-4 py-2.5"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      Back
                    </button>
                  ) : (
                    <div />
                  )}

                  {step < 3 && (
                    <button
                      type="button"
                      onClick={handleNext}
                      className="fi-btn-primary px-6 py-2.5"
                    >
                      Continue
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  )}

                  {step === 3 && (
                    <div className="flex items-center gap-2">
                      {/* Mobile: go to Step 4 Summary before finalizing */}
                      <button
                        type="button"
                        onClick={handleNext}
                        className="fi-btn-primary px-5 py-2.5 lg:hidden"
                      >
                        Review Summary
                        <ArrowRight className="h-4 w-4" />
                      </button>

                      {/* Desktop: submit directly since Live Receipt Summary is already visible */}
                      <button
                        type="submit"
                        disabled={submitting}
                        className="fi-btn-primary hidden px-6 py-2.5 lg:inline-flex"
                      >
                        <Send className="h-4 w-4" />
                        {submitting ? 'Submitting...' : 'Submit Pre-Registration'}
                      </button>
                    </div>
                  )}

                  {step === 4 && (
                    <button
                      type="submit"
                      disabled={submitting}
                      className="fi-btn-primary px-6 py-2.5"
                    >
                      <Send className="h-4 w-4" />
                      {submitting ? 'Submitting...' : 'Finalize & Submit'}
                    </button>
                  )}
                </div>
              </form>

              {/* Desktop Live Receipt Summary (Sticky Right Column) */}
              <aside className="hidden lg:sticky lg:top-20 lg:col-span-5 lg:block">
                {renderReceiptSummary(false)}
              </aside>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
