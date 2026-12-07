import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  CreditCard,
  ImagePlus,
  LogIn,
  RotateCcw,
  Send,
  User,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { DelegateRole, EventSettings, PreRegistration } from '../types';
import { DELEGATE_ROLES } from '../types';
import { OrgCascadeSelect } from '../components/ui/OrgCascadeSelect';
import { CustomSelect } from '../components/ui/CustomSelect';
import { computeAgeCategory, formatCurrency, formatFullName } from '../utils/format';

export const PublicPreRegistrationPage: React.FC = () => {
  const [org, setOrg] = useState({ zoneId: '', circuitId: '', churchId: '' });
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
    setOrg({ zoneId: '', circuitId: '', churchId: '' });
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!org.zoneId || !org.circuitId || !org.churchId) {
      setError('Please select your Zone, Circuit, and Church.');
      return;
    }

    if (!referenceNumber.trim()) {
      setError('Please enter your GCash Reference Number or Bank Transaction #.');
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

  return (
    <div className="min-h-screen">
      {/* Radiant Top Accent Ribbon */}
      <div className="h-1 w-full bg-gradient-to-r from-[#8f4e0c] via-[#e59e1c] to-[#fef08a]" />

      {/* Top Navbar */}
      <header className="sticky top-0 z-20 border-b border-amber-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/nemd-logo.png"
              alt="NEMD Alliance Youth Official Logo"
              className="h-10 w-10 shrink-0 rounded-full object-contain drop-shadow-sm"
            />
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-base font-extrabold tracking-wide text-[#5a3208]">
                  {eventName}
                </span>
              </div>
              <div className="text-[11px] font-medium text-amber-900/70">
                NEMD Alliance Youth • Online Pre-Registration
              </div>
            </div>
          </div>

          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200/90 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 transition hover:border-amber-400 hover:bg-amber-50 hover:text-amber-900"
          >
            <LogIn className="h-3.5 w-3.5" />
            Staff Login
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
        {submitted ? (
          /* Success Screen */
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
        ) : (
          /* Registration Form */
          <div className="space-y-6">
            {/* Official Hero Banner (Full Uncropped 1024x379 Ratio) */}
            <div className="overflow-hidden rounded-2xl border border-amber-300/80 bg-white shadow-lg shadow-amber-900/10">
              <div className="relative bg-[#2b1706]">
                <img
                  src="/sidlak-2026-banner.jpg"
                  alt={`${eventName} — ${eventTagline}`}
                  className="aspect-[1024/379] w-full object-cover"
                />
                <div className="h-1.5 w-full bg-gradient-to-r from-[#8f4e0c] via-[#e59e1c] to-[#fef08a]" />
              </div>
              <div className="flex flex-col justify-between gap-4 bg-gradient-to-r from-[#fffdf7] via-amber-50/40 to-white px-6 py-5 sm:flex-row sm:items-center sm:px-8">
                <div className="flex items-start gap-4">
                  <img
                    src="/nemd-logo.png"
                    alt="NEMD Alliance Youth"
                    className="hidden h-14 w-14 shrink-0 rounded-full object-contain drop-shadow-sm sm:block"
                  />
                  <div>
                    <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-900 ring-1 ring-inset ring-amber-400/50">
                      Official Online Pre-Registration
                    </span>
                    <h1 className="mt-1.5 font-display text-xl font-extrabold tracking-wide text-[#4f2c09] sm:text-2xl">
                      Delegate Pre-Registration Form
                    </h1>
                    <p className="mt-1 text-sm text-stone-600">
                      Complete your church assignment, personal details, and GCash receipt below. No login required.
                    </p>
                  </div>
                </div>
                <div className="shrink-0 rounded-xl border border-amber-200 bg-white px-4 py-2.5 text-left sm:text-right">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-800/75">
                    Pre-Registration Fee
                  </p>
                  <p className="text-xl font-extrabold tabular-nums text-[#5a3208]">
                    {formatCurrency(preRegFee)}
                  </p>
                  <p className="text-[11px] text-stone-500">
                    On-site rate: {formatCurrency(onsiteFee)}
                  </p>
                </div>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-800 shadow-sm">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Section 1: Church & District */}
              <div className="fi-card p-6">
                <div className="mb-4 flex items-center gap-2.5 border-b border-slate-100 pb-3.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                    <Building2 className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      1. Church &amp; District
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
                  onChange={setOrg}
                  enableQuickSearch
                  showZonePills
                  required
                />
              </div>

              {/* Section 2: Personal Information */}
              <div className="fi-card p-6">
                <div className="mb-4 flex items-center gap-2.5 border-b border-slate-100 pb-3.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                    <User className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      2. Personal Information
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
                      <label className="fi-label">Nickname (for ID badge)</label>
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
                        {age && Number(age) > 0 && (
                          <span className="shrink-0 text-xs font-medium text-stone-500">
                            {computeAgeCategory(Number(age))}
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

              {/* Section 3: Contact & GCash Payment */}
              <div className="fi-card p-6">
                <div className="mb-4 flex items-center gap-2.5 border-b border-slate-100 pb-3.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                    <CreditCard className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      3. Contact &amp; GCash / Bank Payment Details
                    </h2>
                    <p className="text-xs text-slate-500">
                      Enter your GCash / bank transaction reference # and upload a payment screenshot for verification
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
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
                  </div>

                  {/* Drag-and-drop Image Upload */}
                  <div>
                    <label className="fi-label">GCash Payment Screenshot</label>
                    {proofPreviewUrl ? (
                      <div className="relative flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row">
                        <img
                          src={proofPreviewUrl}
                          alt="Payment proof preview"
                          className="h-32 w-32 rounded-lg border border-slate-200 bg-white object-cover shadow-sm"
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
                            className="mt-3 inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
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
                        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition ${
                          dragActive
                            ? 'border-amber-500 bg-amber-50/70'
                            : 'border-slate-300 bg-slate-50/70 hover:border-amber-400 hover:bg-amber-50/30'
                        }`}
                      >
                        <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100/80 text-amber-700">
                          <ImagePlus className="h-5 w-5" />
                        </div>
                        <p className="text-sm font-semibold text-slate-700">
                          Drag &amp; drop your GCash screenshot here, or{' '}
                          <span className="text-amber-600 underline">browse</span>
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          PNG, JPG, or WEBP image up to 10MB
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

              {/* Submit Button */}
              <div className="flex items-center justify-end gap-3">
                <button
                  type="submit"
                  disabled={submitting}
                  className="fi-btn-primary w-full py-3 text-base sm:w-auto sm:px-8"
                >
                  <Send className="h-4 w-4" />
                  {submitting ? 'Submitting Registration...' : 'Submit Pre-Registration'}
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
};
