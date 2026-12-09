import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ImagePlus,
  RotateCcw,
  Send,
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
  { id: 1, title: 'Church', short: 'Church' },
  { id: 2, title: 'Personal Details', short: 'Details' },
  { id: 3, title: 'Payment', short: 'Payment' },
  { id: 4, title: 'Summary', short: 'Summary', mobileOnly: true },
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
      : '';

  const parsedAgeNum = Number(age);
  const hasValidAge = Boolean(age.trim() && Number.isFinite(parsedAgeNum) && parsedAgeNum > 0);
  const parsedAmountNum =
    amountPaid !== '' && Number.isFinite(Number(amountPaid)) ? Number(amountPaid) : preRegFee;

  const renderReceiptSummary = (isMobileReview = false) => (
    <div className="rounded-xl border border-stone-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-stone-100 px-5 py-3.5">
        <h3 className="text-sm font-semibold text-stone-900">
          {isMobileReview ? 'Review Summary' : 'Receipt Summary'}
        </h3>
        <span className="text-xs font-medium text-stone-500">{eventName}</span>
      </div>

      <div className="divide-y divide-stone-100 px-5 text-sm">
        {/* Delegate */}
        <div className="py-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-stone-400">Delegate</span>
            {isMobileReview && (
              <button
                type="button"
                onClick={() => goToStep(2)}
                className="text-xs font-medium text-amber-700 hover:underline"
              >
                Edit
              </button>
            )}
          </div>
          <p className="mt-1 font-semibold text-stone-900">
            {previewFullName || '—'}
          </p>
          <p className="mt-0.5 text-xs text-stone-500">
            {[
              formatRoleLabel(role),
              isPk ? 'PK' : null,
              hasValidAge ? `${parsedAgeNum} yrs (${computeAgeCategory(parsedAgeNum)})` : null,
              nickname.trim() ? `ID: ${nickname.trim()}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>

        {/* Church */}
        <div className="py-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-stone-400">Church</span>
            {isMobileReview && (
              <button
                type="button"
                onClick={() => goToStep(1)}
                className="text-xs font-medium text-amber-700 hover:underline"
              >
                Edit
              </button>
            )}
          </div>
          <p className="mt-1 font-medium text-stone-900">
            {orgMeta.churchName || '—'}
          </p>
          {orgMeta.churchName && (
            <p className="mt-0.5 text-xs text-stone-500">
              {[orgMeta.zoneName, orgMeta.circuitName].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>

        {/* Payment */}
        <div className="space-y-1.5 py-3.5 text-xs">
          <div className="flex items-center justify-between pb-0.5">
            <span className="font-medium text-stone-400">Payment</span>
            {isMobileReview && (
              <button
                type="button"
                onClick={() => goToStep(3)}
                className="font-medium text-amber-700 hover:underline"
              >
                Edit
              </button>
            )}
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-stone-500">Reference #</span>
            <span className="font-mono font-medium text-stone-800">
              {referenceNumber.trim() || '—'}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-stone-500">Contact #</span>
            <span className="text-stone-800">{contactNumber.trim() || '—'}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-stone-500">Screenshot</span>
            <span className={proofFile ? 'font-medium text-emerald-700' : 'text-stone-500'}>
              {proofFile ? 'Attached' : 'None'}
            </span>
          </div>
          {concerns.trim() && (
            <div className="flex justify-between gap-2">
              <span className="text-stone-500">Concerns</span>
              <span className="text-right text-stone-700">{concerns.trim()}</span>
            </div>
          )}
        </div>

        {/* Totals */}
        <div className="space-y-1.5 py-3.5">
          <div className="flex justify-between text-xs text-stone-500">
            <span>Pre-reg rate (On-site: {formatCurrency(onsiteFee)})</span>
            <span className="tabular-nums">{formatCurrency(preRegFee)}</span>
          </div>
          <div className="flex items-baseline justify-between pt-1">
            <span className="text-sm font-semibold text-stone-900">Amount Paid</span>
            <span className="text-xl font-bold tabular-nums text-[#7a440b]">
              {formatCurrency(parsedAmountNum)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#fcfaf5]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-20 border-b border-stone-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <img
              src="/nemd-logo.png"
              alt="NEMD Alliance Youth"
              className="h-8 w-8 shrink-0 rounded-full object-contain"
            />
            <div>
              <span className="text-sm font-bold text-stone-900">{eventName}</span>
              <span className="hidden text-xs text-stone-500 sm:inline">
                {' '}
                · Online Pre-Registration
              </span>
            </div>
          </div>

          <div className="text-xs text-stone-600">
            Fee:{' '}
            <span className="font-semibold tabular-nums text-stone-900">
              {formatCurrency(preRegFee)}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        {submitted ? (
          /* Success Screen */
          <div className="mx-auto max-w-xl rounded-xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-stone-900">
                  Pre-Registration Submitted
                </h1>
                <p className="text-xs text-stone-500">
                  Pending verification by the {eventName} registration team.
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 rounded-lg border border-stone-200 bg-stone-50/70 p-4 text-sm sm:grid-cols-2">
              <div>
                <p className="text-xs text-stone-500">Delegate</p>
                <p className="font-semibold text-stone-900">{formatFullName(submitted)}</p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Church</p>
                <p className="font-medium text-stone-900">{submitted.church_name}</p>
                <p className="text-xs text-stone-500">
                  {submitted.zone_name} · {submitted.circuit_name}
                </p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Reference #</p>
                <p className="font-mono font-medium text-stone-900">
                  {submitted.reference_number || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Amount Paid</p>
                <p className="font-semibold tabular-nums text-stone-900">
                  {submitted.amount_paid !== null ? formatCurrency(submitted.amount_paid) : '—'}
                </p>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={resetForm}
                className="fi-btn-primary px-5 py-2.5"
              >
                <RotateCcw className="h-4 w-4" />
                Register Another Delegate
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Clean Title + Stepper */}
            <div className="flex flex-col justify-between gap-4 border-b border-stone-200 pb-4 sm:flex-row sm:items-center">
              <div>
                <h1 className="text-xl font-bold text-stone-900">
                  Delegate Pre-Registration
                </h1>
                <p className="text-xs text-stone-500">
                  Complete the steps below to submit your registration.
                </p>
              </div>

              <ol className="flex items-center gap-2 sm:gap-3">
                {STEP_ITEMS.map((item, idx) => {
                  const isActive = step === item.id;
                  const isCompleted = step > item.id;
                  return (
                    <li
                      key={item.id}
                      className={`flex items-center gap-2 ${
                        item.mobileOnly ? 'lg:hidden' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (item.id <= step) goToStep(item.id);
                        }}
                        disabled={item.id > step}
                        className={`flex items-center gap-1.5 text-xs font-medium transition ${
                          item.id <= step ? 'cursor-pointer' : 'cursor-default opacity-50'
                        }`}
                      >
                        <span
                          className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold ${
                            isCompleted
                              ? 'bg-emerald-600 text-white'
                              : isActive
                                ? 'bg-[#8f4e0c] text-white'
                                : 'border border-stone-300 bg-white text-stone-500'
                          }`}
                        >
                          {isCompleted ? <Check className="h-3.5 w-3.5" /> : item.id}
                        </span>
                        <span
                          className={
                            isActive
                              ? 'font-semibold text-stone-900'
                              : isCompleted
                                ? 'text-emerald-700'
                                : 'text-stone-500'
                          }
                        >
                          <span className="hidden sm:inline">{item.title}</span>
                          <span className="sm:hidden">{item.short}</span>
                        </span>
                      </button>
                      {idx < STEP_ITEMS.length - 1 && (
                        <span
                          className={`text-stone-300 ${
                            item.id === 3 ? 'lg:hidden' : ''
                          }`}
                        >
                          /
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>

            {error && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{error}</span>
              </div>
            )}

            {/* Main 2-Column Layout */}
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
              <form onSubmit={handleFormSubmit} className="space-y-4 lg:col-span-7">
                {/* Step 1: Church */}
                {step === 1 && (
                  <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
                    <h2 className="text-base font-semibold text-stone-900">
                      Church &amp; District
                    </h2>
                    <p className="mb-4 text-xs text-stone-500">
                      Select your Zone, Circuit/Cluster, and Local Church.
                    </p>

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

                {/* Step 2: Personal Details */}
                {step === 2 && (
                  <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
                    <h2 className="text-base font-semibold text-stone-900">
                      Personal Details
                    </h2>
                    <p className="mb-4 text-xs text-stone-500">
                      Enter your details as they should appear on your event ID.
                    </p>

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
                          <label className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg border border-stone-200 bg-stone-50 px-3.5 py-2 text-sm font-medium text-stone-700 transition hover:bg-amber-50/40">
                            <input
                              type="checkbox"
                              checked={isPk}
                              onChange={(e) => setIsPk(e.target.checked)}
                              className="h-4 w-4 rounded border-stone-300 text-amber-600 focus:ring-amber-500"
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

                {/* Step 3: Payment & Proof */}
                {step === 3 && (
                  <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
                    <h2 className="text-base font-semibold text-stone-900">
                      Contact &amp; Payment
                    </h2>
                    <p className="mb-4 text-xs text-stone-500">
                      Provide your GCash or bank transaction reference and payment screenshot.
                    </p>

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
                            Amount Paid (PHP) · Rate: {formatCurrency(preRegFee)}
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
                          GCash / Bank Reference # <span className="text-rose-500">*</span>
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

                      <div>
                        <label className="fi-label">Payment Screenshot</label>
                        {proofPreviewUrl ? (
                          <div className="flex flex-col items-center gap-3 rounded-lg border border-stone-200 bg-stone-50 p-3.5 sm:flex-row">
                            <img
                              src={proofPreviewUrl}
                              alt="Payment proof preview"
                              className="h-24 w-24 rounded-md border border-stone-200 bg-white object-cover"
                            />
                            <div className="min-w-0 flex-1 text-center sm:text-left">
                              <p className="truncate text-sm font-medium text-stone-900">
                                {proofFile?.name}
                              </p>
                              <p className="text-xs text-stone-500">
                                {proofFile ? `${(proofFile.size / 1024).toFixed(1)} KB` : ''}
                              </p>
                              <button
                                type="button"
                                onClick={() => handleFileSelect(null)}
                                className="mt-2 inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50"
                              >
                                <X className="h-3.5 w-3.5" />
                                Remove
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
                            className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-6 py-6 text-center transition ${
                              dragActive
                                ? 'border-amber-500 bg-amber-50/60'
                                : 'border-stone-300 bg-stone-50/70 hover:border-amber-400 hover:bg-amber-50/30'
                            }`}
                          >
                            <ImagePlus className="mb-2 h-5 w-5 text-stone-400" />
                            <p className="text-sm font-medium text-stone-700">
                              Drop screenshot here, or{' '}
                              <span className="text-amber-700 underline">browse</span>
                            </p>
                            <p className="mt-0.5 text-xs text-stone-500">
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

                {/* Step 4 (Mobile Summary before finalizing) */}
                {step === 4 && renderReceiptSummary(true)}

                {/* Navigation */}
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
                    <>
                      <button
                        type="button"
                        onClick={handleNext}
                        className="fi-btn-primary px-5 py-2.5 lg:hidden"
                      >
                        Review Summary
                        <ArrowRight className="h-4 w-4" />
                      </button>

                      <button
                        type="submit"
                        disabled={submitting}
                        className="fi-btn-primary hidden px-6 py-2.5 lg:inline-flex"
                      >
                        <Send className="h-4 w-4" />
                        {submitting ? 'Submitting...' : 'Submit Pre-Registration'}
                      </button>
                    </>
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

              {/* Desktop Live Receipt Summary */}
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
