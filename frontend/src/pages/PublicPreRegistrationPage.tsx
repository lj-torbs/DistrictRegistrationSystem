import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ImagePlus,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { isFeeExempt } from '../utils/fees';
import { api, ApiError } from '../api/client';
import { enqueueOfflineSubmission, isOfflineOrNetworkError } from '../utils/offlineSync';
import type { DelegateRole, EventSettings, PreRegistration } from '../types';
import { DELEGATE_ROLES } from '../types';
import { OrgCascadeSelect, type OrgSelectionMeta } from '../components/ui/OrgCascadeSelect';
import { CustomSelect } from '../components/ui/CustomSelect';
import { CategoryPicker } from '../components/ui/CategoryPicker';
import { categoryAgeError, categoryShort, type DelegateCategory } from '../utils/categories';
import {
  computeAgeCategory,
  formatCurrency,
  formatFullName,
  formatRoleLabel,
} from '../utils/format';

type WizardStep = 1 | 2 | 3 | 4;
type RegMode = 'individual' | 'group';

interface GroupDelegateDraft {
  key: string;
  firstName: string;
  lastName: string;
  middleName: string;
  suffix: string;
  nickname: string;
  age: string;
  role: DelegateRole;
  isPk: boolean;
  category?: string;
  concerns: string;
}

const makeEmptyDraft = (): GroupDelegateDraft => ({
  key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  firstName: '',
  lastName: '',
  middleName: '',
  suffix: '',
  nickname: '',
  age: '',
  role: 'delegate',
  isPk: false,
  category: '',
  concerns: '',
});

const STEP_ITEMS: { id: WizardStep; title: string; short: string; mobileOnly?: boolean }[] = [
  { id: 1, title: 'Church', short: 'Church' },
  { id: 2, title: 'Delegates', short: 'Details' },
  { id: 3, title: 'Payment', short: 'Payment' },
  { id: 4, title: 'Summary', short: 'Summary', mobileOnly: true },
];

const PREREG_DRAFT_KEY = 'sidlak_prereg_wizard_draft_v1';

interface PreRegWizardDraft {
  step: WizardStep;
  regMode: RegMode;
  org: { zoneId: string; circuitId: string; churchId: string };
  orgMeta: OrgSelectionMeta;
  firstName: string;
  lastName: string;
  middleName: string;
  suffix: string;
  nickname: string;
  age: string;
  role: DelegateRole;
  isPk: boolean;
  category?: string;
  concerns: string;
  groupDelegates: GroupDelegateDraft[];
  contactNumber: string;
  amountPaid: string;
  amountTouched: boolean;
  referenceNumber: string;
}

function loadPreRegDraft(): PreRegWizardDraft | null {
  try {
    const raw = localStorage.getItem(PREREG_DRAFT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PreRegWizardDraft;
  } catch {
    return null;
  }
}

export const PublicPreRegistrationPage: React.FC = () => {
  const navigate = useNavigate();
  const [initialDraft] = useState<PreRegWizardDraft | null>(() => loadPreRegDraft());
  const [step, setStep] = useState<WizardStep>(initialDraft?.step ?? 1);
  const [regMode, setRegMode] = useState<RegMode>(initialDraft?.regMode ?? 'individual');

  const [org, setOrg] = useState(
    initialDraft?.org ?? { zoneId: '', circuitId: '', churchId: '' }
  );
  const [orgMeta, setOrgMeta] = useState<OrgSelectionMeta>(
    initialDraft?.orgMeta ?? {
      zoneName: '',
      circuitName: '',
      churchName: '',
    }
  );

  // Individual fields
  const [firstName, setFirstName] = useState(initialDraft?.firstName ?? '');
  const [lastName, setLastName] = useState(initialDraft?.lastName ?? '');
  const [middleName, setMiddleName] = useState(initialDraft?.middleName ?? '');
  const [suffix, setSuffix] = useState(initialDraft?.suffix ?? '');
  const [nickname, setNickname] = useState(initialDraft?.nickname ?? '');
  const [age, setAge] = useState(initialDraft?.age ?? '');
  const [role, setRole] = useState<DelegateRole>(initialDraft?.role ?? 'delegate');
  const [isPk, setIsPk] = useState(initialDraft?.isPk ?? false);
  const [category, setCategory] = useState(initialDraft?.category ?? '');
  const [concerns, setConcerns] = useState(initialDraft?.concerns ?? '');

  // Group fields
  const [groupDelegates, setGroupDelegates] = useState<GroupDelegateDraft[]>(() =>
    initialDraft?.groupDelegates && initialDraft.groupDelegates.length > 0
      ? initialDraft.groupDelegates
      : [makeEmptyDraft(), makeEmptyDraft()]
  );

  // Shared payment & contact
  const [contactNumber, setContactNumber] = useState(initialDraft?.contactNumber ?? '');
  const [eventSettings, setEventSettings] = useState<EventSettings | null>(null);
  const [amountPaid, setAmountPaid] = useState(initialDraft?.amountPaid ?? '720');
  const [amountTouched, setAmountTouched] = useState(initialDraft?.amountTouched ?? false);
  const [referenceNumber, setReferenceNumber] = useState(initialDraft?.referenceNumber ?? '');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedList, setSubmittedList] = useState<PreRegistration[] | null>(null);
  const [submittedOffline, setSubmittedOffline] = useState(false);

  useEffect(() => {
    api.public
      .getSettings()
      .then((s) => {
        setEventSettings(s);
        if (!initialDraft?.amountTouched) {
          setAmountPaid(String(s.pre_reg_fee));
        }
      })
      .catch(() => {});
  }, [initialDraft]);

  // Persist wizard draft across step navigation & page reloads
  useEffect(() => {
    if (submittedList) return;
    try {
      const draft: PreRegWizardDraft = {
        step,
        regMode,
        org,
        orgMeta,
        firstName,
        lastName,
        middleName,
        suffix,
        nickname,
        age,
        role,
        isPk,
        category,
        concerns,
        groupDelegates,
        contactNumber,
        amountPaid,
        amountTouched,
        referenceNumber,
      };
      localStorage.setItem(PREREG_DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // ignore storage quota errors
    }
  }, [
    submittedList,
    step,
    regMode,
    org,
    orgMeta,
    firstName,
    lastName,
    middleName,
    suffix,
    nickname,
    age,
    role,
    isPk,
    category,
    concerns,
    groupDelegates,
    contactNumber,
    amountPaid,
    amountTouched,
    referenceNumber,
  ]);

  const preRegFee = eventSettings?.pre_reg_fee ?? 720;
  const onsiteFee = eventSettings?.onsite_fee ?? 750;
  const eventName = eventSettings?.event_name || 'SIDLAK 2026';

  const delegateCount = regMode === 'group' ? groupDelegates.length : 1;
  const payingCount =
    regMode === 'group'
      ? groupDelegates.filter((d) => !isFeeExempt(d.role)).length
      : isFeeExempt(role)
        ? 0
        : 1;
  const expectedGroupTotal = preRegFee * payingCount;

  // Keep default Amount Paid synced with mode/count unless manually edited
  useEffect(() => {
    if (!amountTouched) {
      setAmountPaid(String(expectedGroupTotal));
    }
  }, [expectedGroupTotal, amountTouched]);

  const handleModeChange = (nextMode: RegMode) => {
    setRegMode(nextMode);
    setAmountTouched(false);
    setError(null);
  };

  const updateGroupRow = <K extends keyof GroupDelegateDraft>(
    key: string,
    field: K,
    value: GroupDelegateDraft[K]
  ) => {
    setGroupDelegates((prev) =>
      prev.map((row) => (row.key === key ? { ...row, [field]: value } : row))
    );
  };

  const addGroupRow = () => {
    if (groupDelegates.length >= 50) {
      setError('Maximum of 50 delegates per group submission.');
      return;
    }
    setGroupDelegates((prev) => [...prev, makeEmptyDraft()]);
  };

  const removeGroupRow = (key: string) => {
    if (groupDelegates.length <= 1) return;
    setGroupDelegates((prev) => prev.filter((row) => row.key !== key));
  };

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
    setRegMode('individual');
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
    setCategory('');
    setConcerns('');
    setGroupDelegates([makeEmptyDraft(), makeEmptyDraft()]);
    setContactNumber('');
    setAmountTouched(false);
    setAmountPaid(String(eventSettings?.pre_reg_fee ?? 720));
    setReferenceNumber('');
    handleFileSelect(null);
    setError(null);
    setSubmittedList(null);
    setSubmittedOffline(false);
    try {
      localStorage.removeItem(PREREG_DRAFT_KEY);
    } catch {
      // ignore
    }
  };

  const validateStep1 = (): boolean => {
    if (!org.zoneId || !org.circuitId || !org.churchId) {
      setError('Please select your Zone, Circuit, and Local Church before continuing.');
      return false;
    }
    return true;
  };

  const validateStep2 = (): boolean => {
    if (regMode === 'individual') {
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
      if (!category) {
        setError('Please choose your registration category.');
        return false;
      }
      const ageProblem = categoryAgeError(category, parsedAge);
      if (ageProblem) {
        setError(ageProblem);
        return false;
      }
      return true;
    }

    if (groupDelegates.length === 0) {
      setError('Please add at least one delegate.');
      return false;
    }
    for (let i = 0; i < groupDelegates.length; i += 1) {
      const d = groupDelegates[i];
      const num = i + 1;
      if (!d.firstName.trim()) {
        setError(`Delegate #${num}: First Name is required.`);
        return false;
      }
      if (!d.lastName.trim()) {
        setError(`Delegate #${num}: Last Name is required.`);
        return false;
      }
      const parsedAge = Number(d.age);
      if (!d.age.trim() || !Number.isFinite(parsedAge) || parsedAge < 1 || parsedAge > 120) {
        setError(`Delegate #${num}: Please enter a valid Age (1 to 120).`);
        return false;
      }
      if (!d.category) {
        setError(`Delegate #${num}: Please choose a registration category.`);
        return false;
      }
      const groupAgeProblem = categoryAgeError(d.category, parsedAge);
      if (groupAgeProblem) {
        setError(`Delegate #${num}: ${groupAgeProblem}`);
        return false;
      }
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
      if (regMode === 'individual') {
        fd.append('first_name', firstName.trim());
        fd.append('last_name', lastName.trim());
        if (middleName.trim()) fd.append('middle_name', middleName.trim());
        if (suffix.trim()) fd.append('suffix', suffix.trim());
        if (nickname.trim()) fd.append('nickname', nickname.trim());
        fd.append('age', String(Number(age)));
        fd.append('role', role);
        fd.append('is_pk', String(isPk));
        fd.append('category', category);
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
        setSubmittedOffline(false);
        setSubmittedList([created]);
      } else {
        const payload = groupDelegates.map((d) => ({
          first_name: d.firstName.trim(),
          last_name: d.lastName.trim(),
          middle_name: d.middleName.trim() || null,
          suffix: d.suffix.trim() || '',
          nickname: d.nickname.trim() || null,
          age: Number(d.age),
          role: d.role,
          is_pk: d.category === 'pk' || d.isPk,
          category: d.category || '',
          concerns: d.concerns.trim() || 'NA',
        }));
        fd.append('delegates_json', JSON.stringify(payload));
        if (contactNumber.trim()) fd.append('contact_number', contactNumber.trim());
        if (amountPaid !== '') fd.append('amount_paid', String(Number(amountPaid)));
        if (referenceNumber.trim()) fd.append('reference_number', referenceNumber.trim());
        fd.append('zone_id', org.zoneId);
        fd.append('circuit_id', org.circuitId);
        fd.append('church_id', org.churchId);
        if (proofFile) {
          fd.append('proof_of_payment', proofFile);
        }

        const createdBatch = await api.public.createPreRegistrationBatch(fd);
        setSubmittedOffline(false);
        setSubmittedList(createdBatch);
      }

      try {
        localStorage.removeItem(PREREG_DRAFT_KEY);
      } catch {
        // ignore
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      if (isOfflineOrNetworkError(err)) {
        try {
          if (regMode === 'individual') {
            const payload = {
              first_name: firstName.trim(),
              last_name: lastName.trim(),
              middle_name: middleName.trim() || '',
              suffix: suffix.trim() || '',
              nickname: nickname.trim() || '',
              age: String(Number(age)),
              role,
              is_pk: String(isPk),
              category,
              concerns: concerns.trim() || 'NA',
              contact_number: contactNumber.trim(),
              amount_paid: amountPaid !== '' ? String(Number(amountPaid)) : '',
              reference_number: referenceNumber.trim(),
              zone_id: org.zoneId,
              circuit_id: org.circuitId,
              church_id: org.churchId,
            };
            await enqueueOfflineSubmission({
              kind: 'prereg_single',
              payload,
              fileBlob: proofFile || undefined,
              fileName: proofFile?.name,
              fileType: proofFile?.type,
              label: `${firstName.trim()} ${lastName.trim()}`,
              summary: `${orgMeta.churchName} · ${formatCurrency(Number(amountPaid || preRegFee))}`,
            });
            setSubmittedOffline(true);
            setSubmittedList([
              {
                id: Date.now(),
                first_name: firstName.trim(),
                last_name: lastName.trim(),
                middle_name: middleName.trim() || null,
                suffix: suffix.trim() || '',
                nickname: nickname.trim() || null,
                age: Number(age),
                age_category: computeAgeCategory(Number(age)),
                role,
                is_pk: isPk,
                category: (category || null) as DelegateCategory | null,
                concerns: concerns.trim() || 'NA',
                contact_number: contactNumber.trim() || null,
                amount_paid: Number(amountPaid || preRegFee),
                reference_number: referenceNumber.trim(),
                proof_of_payment_url: null,
                status: 'pending',
                submission_date: new Date().toISOString(),
                created_at: new Date().toISOString(),
                zone_id: Number(org.zoneId),
                circuit_id: Number(org.circuitId),
                church_id: Number(org.churchId),
                zone_name: orgMeta.zoneName,
                circuit_name: orgMeta.circuitName,
                church_name: orgMeta.churchName,
              },
            ]);
          } else {
            const items = groupDelegates.map((d) => ({
              first_name: d.firstName.trim(),
              last_name: d.lastName.trim(),
              middle_name: d.middleName.trim() || null,
              suffix: d.suffix.trim() || '',
              nickname: d.nickname.trim() || null,
              age: Number(d.age),
              role: d.role,
              is_pk: d.category === 'pk' || d.isPk,
              category: d.category || '',
              concerns: d.concerns.trim() || 'NA',
            }));
            const payload = {
              delegates_json: JSON.stringify(items),
              contact_number: contactNumber.trim(),
              amount_paid: amountPaid !== '' ? String(Number(amountPaid)) : '',
              reference_number: referenceNumber.trim(),
              zone_id: org.zoneId,
              circuit_id: org.circuitId,
              church_id: org.churchId,
            };
            await enqueueOfflineSubmission({
              kind: 'prereg_batch',
              payload,
              fileBlob: proofFile || undefined,
              fileName: proofFile?.name,
              fileType: proofFile?.type,
              label: `${items.length} delegates (${orgMeta.churchName})`,
              summary: `${formatCurrency(Number(amountPaid || expectedGroupTotal))}`,
            });
            setSubmittedOffline(true);
            setSubmittedList(
              items.map((d, i) => ({
                id: Date.now() + i,
                first_name: d.first_name,
                last_name: d.last_name,
                middle_name: d.middle_name,
                suffix: d.suffix,
                nickname: d.nickname,
                age: d.age,
                age_category: computeAgeCategory(d.age),
                role: d.role,
                is_pk: d.is_pk,
                category: (d.category || null) as DelegateCategory | null,
                concerns: d.concerns,
                contact_number: contactNumber.trim() || null,
                amount_paid: i === 0 ? Number(amountPaid || expectedGroupTotal) : 0,
                reference_number: referenceNumber.trim(),
                proof_of_payment_url: null,
                status: 'pending',
                submission_date: new Date().toISOString(),
                created_at: new Date().toISOString(),
                zone_id: Number(org.zoneId),
                circuit_id: Number(org.circuitId),
                church_id: Number(org.churchId),
                zone_name: orgMeta.zoneName,
                circuit_name: orgMeta.circuitName,
                church_name: orgMeta.churchName,
              }))
            );
          }
          try {
            localStorage.removeItem(PREREG_DRAFT_KEY);
          } catch {
            // ignore
          }
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        } catch {
          setError('Offline save failed. Please keep this page open until back online.');
          return;
        }
      }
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
    amountPaid !== '' && Number.isFinite(Number(amountPaid))
      ? Number(amountPaid)
      : expectedGroupTotal;

  const renderReceiptSummary = (isMobileReview = false) => (
    <div className="rounded-xl border border-stone-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-stone-100 px-5 py-3.5">
        <h3 className="text-sm font-semibold text-stone-900">
          {isMobileReview ? 'Review Summary' : 'Receipt Summary'}
        </h3>
        <span className="text-xs font-medium text-stone-500">
          {regMode === 'group' ? `Group (${delegateCount})` : eventName}
        </span>
      </div>

      <div className="divide-y divide-stone-100 px-5 text-sm">
        {/* Delegate(s) */}
        <div className="py-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-stone-400">
              {regMode === 'group' ? `Delegates (${delegateCount})` : 'Delegate'}
            </span>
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

          {regMode === 'individual' ? (
            <>
              <p className="mt-1 font-semibold text-stone-900">{previewFullName || '—'}</p>
              <p className="mt-0.5 text-xs text-stone-500">
                {[
                  formatRoleLabel(role),
                  categoryShort(category) || null,
                  hasValidAge ? `${parsedAgeNum} yrs (${computeAgeCategory(parsedAgeNum)})` : null,
                  nickname.trim() ? `ID: ${nickname.trim()}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </>
          ) : (
            <ul className="mt-1.5 max-h-48 space-y-1.5 overflow-y-auto pr-1 text-xs">
              {groupDelegates.map((d, idx) => {
                const name = [d.firstName.trim(), d.lastName.trim()].filter(Boolean).join(' ');
                const ageNum = Number(d.age);
                return (
                  <li key={d.key} className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-medium text-stone-800">
                      {idx + 1}. {name || '—'}
                    </span>
                    <span className="shrink-0 text-stone-500">
                      {formatRoleLabel(d.role)}
                      {d.age.trim() && Number.isFinite(ageNum) && ageNum > 0 ? ` · ${ageNum}` : ''}
                      {d.category ? ` · ${categoryShort(d.category)}` : ''}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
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
          <p className="mt-1 font-medium text-stone-900">{orgMeta.churchName || '—'}</p>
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
          {regMode === 'individual' && concerns.trim() && (
            <div className="flex justify-between gap-2">
              <span className="text-stone-500">Concerns</span>
              <span className="text-right text-stone-700">{concerns.trim()}</span>
            </div>
          )}
        </div>

        {/* Totals */}
        <div className="space-y-1.5 py-3.5">
          <div className="flex justify-between text-xs text-stone-500">
            <span>
              {regMode === 'group'
                ? `${payingCount} × ${formatCurrency(preRegFee)}`
                : `Pre-reg rate (On-site: ${formatCurrency(onsiteFee)})`}
            </span>
            <span className="tabular-nums">{formatCurrency(expectedGroupTotal)}</span>
          </div>
          <div className="flex items-baseline justify-between pt-1">
            <span className="text-sm font-semibold text-stone-900">
              {regMode === 'group' ? 'Total Amount Paid' : 'Amount Paid'}
            </span>
            <span className="text-xl font-bold tabular-nums text-[#7a440b]">
              {formatCurrency(parsedAmountNum)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  const submittedTotalAmount = (submittedList || []).reduce(
    (sum, item) => sum + (item.amount_paid ?? 0),
    0
  );

  return (
    <div className="min-h-screen bg-[#fcfaf5] dark:bg-[#13110e]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-20 border-b border-stone-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <img
              src="/nemd-logo.png"
              alt="NEMD Alliance Youth"
              onDoubleClick={() => navigate('/login')}
              className="h-8 w-8 shrink-0 rounded-full object-contain select-none"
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
        {submittedList ? (
          /* Success Screen */
          <div className="mx-auto max-w-xl rounded-xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-stone-900">
                  {submittedOffline
                    ? 'Saved Offline — Queued for Sync'
                    : submittedList.length > 1
                      ? `${submittedList.length} Pre-Registrations Submitted`
                      : 'Pre-Registration Submitted'}
                </h1>
                <p className="text-xs text-stone-500">
                  {submittedOffline
                    ? 'Your registration is saved safely on this device and will upload automatically once internet returns.'
                    : `Pending verification by the ${eventName} registration team.`}
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-3 rounded-lg border border-stone-200 bg-stone-50/70 p-4 text-sm">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-stone-500">Church</p>
                  <p className="font-medium text-stone-900">{submittedList[0].church_name}</p>
                  <p className="text-xs text-stone-500">
                    {submittedList[0].zone_name} · {submittedList[0].circuit_name}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-stone-500">Reference # &amp; Total Paid</p>
                  <p className="font-mono font-medium text-stone-900">
                    {submittedList[0].reference_number || '—'}
                  </p>
                  <p className="text-xs font-semibold tabular-nums text-stone-700">
                    {formatCurrency(submittedTotalAmount)}
                  </p>
                </div>
              </div>

              <div className="border-t border-stone-200 pt-3">
                <p className="mb-1.5 text-xs text-stone-500">
                  {submittedList.length > 1 ? 'Registered Delegates' : 'Delegate'}
                </p>
                <ul className="space-y-1">
                  {submittedList.map((item, idx) => (
                    <li key={item.id} className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-stone-900">
                        {submittedList.length > 1 ? `${idx + 1}. ` : ''}
                        {formatFullName(item)}
                      </span>
                      <span className="text-stone-500">{formatRoleLabel(item.role)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button type="button" onClick={resetForm} className="fi-btn-primary px-5 py-2.5">
                <RotateCcw className="h-4 w-4" />
                Register Another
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
                          <span className="hidden sm:inline">
                            {item.id === 2 && regMode === 'individual' ? 'Personal Details' : item.title}
                          </span>
                          <span className="sm:hidden">{item.short}</span>
                        </span>
                      </button>
                      {idx < STEP_ITEMS.length - 1 && (
                        <span className={`text-stone-300 ${item.id === 3 ? 'lg:hidden' : ''}`}>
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
                <div key={step} className="animate-step-in">
                {/* Step 1: Church & Mode */}
                {step === 1 && (
                  <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
                    <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div>
                        <h2 className="text-base font-semibold text-stone-900">
                          Church &amp; Registration Type
                        </h2>
                        <p className="text-xs text-stone-500">
                          Choose Individual or Group, then select your church.
                        </p>
                      </div>

                      <div className="inline-flex rounded-lg border border-stone-200 bg-stone-50 p-1">
                        <button
                          type="button"
                          onClick={() => handleModeChange('individual')}
                          className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                            regMode === 'individual'
                              ? 'bg-white text-stone-900 shadow-sm'
                              : 'text-stone-500 hover:text-stone-800'
                          }`}
                        >
                          Individual
                        </button>
                        <button
                          type="button"
                          onClick={() => handleModeChange('group')}
                          className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                            regMode === 'group'
                              ? 'bg-white text-stone-900 shadow-sm'
                              : 'text-stone-500 hover:text-stone-800'
                          }`}
                        >
                          Group ({groupDelegates.length})
                        </button>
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

                {/* Step 2: Individual Personal Details OR Group Delegates */}
                {step === 2 && regMode === 'individual' && (
                  <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
                    <h2 className="text-base font-semibold text-stone-900">Personal Details</h2>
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

                      </div>

                      <div>
                        <label className="fi-label">
                          Registration category <span className="text-rose-600">*</span>
                        </label>
                        <CategoryPicker
                          value={category}
                          age={hasValidAge ? parsedAgeNum : null}
                          required
                          onChange={(val) => {
                            setCategory(val);
                            setIsPk(val === 'pk');
                          }}
                        />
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

                {step === 2 && regMode === 'group' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-white px-5 py-3.5 shadow-sm">
                      <div>
                        <h2 className="text-base font-semibold text-stone-900">
                          Group Delegates ({groupDelegates.length})
                        </h2>
                        <p className="text-xs text-stone-500">
                          Add everyone covered by this payment for {orgMeta.churchName || 'your church'}.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={addGroupRow}
                        className="fi-btn-secondary px-3 py-1.5 text-xs"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Delegate
                      </button>
                    </div>

                    {groupDelegates.map((d, idx) => {
                      const dAge = Number(d.age);
                      const dValidAge = Boolean(
                        d.age.trim() && Number.isFinite(dAge) && dAge > 0
                      );
                      return (
                        <div
                          key={d.key}
                          className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5"
                        >
                          <div className="mb-3 flex items-center justify-between border-b border-stone-100 pb-2.5">
                            <span className="text-xs font-semibold text-stone-700">
                              Delegate #{idx + 1}
                            </span>
                            {groupDelegates.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeGroupRow(d.key)}
                                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Remove
                              </button>
                            )}
                          </div>

                          <div className="space-y-3">
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                              <div>
                                <label className="fi-label">
                                  First Name <span className="text-rose-500">*</span>
                                </label>
                                <input
                                  type="text"
                                  required
                                  placeholder="Juan"
                                  className="fi-input"
                                  value={d.firstName}
                                  onChange={(e) => updateGroupRow(d.key, 'firstName', e.target.value)}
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
                                  value={d.lastName}
                                  onChange={(e) => updateGroupRow(d.key, 'lastName', e.target.value)}
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                              <div>
                                <label className="fi-label">Middle Name</label>
                                <input
                                  type="text"
                                  placeholder="Optional"
                                  className="fi-input"
                                  value={d.middleName}
                                  onChange={(e) =>
                                    updateGroupRow(d.key, 'middleName', e.target.value)
                                  }
                                />
                              </div>
                              <div>
                                <label className="fi-label">Suffix</label>
                                <input
                                  type="text"
                                  placeholder="Jr., III"
                                  className="fi-input"
                                  value={d.suffix}
                                  onChange={(e) => updateGroupRow(d.key, 'suffix', e.target.value)}
                                />
                              </div>
                              <div>
                                <label className="fi-label">Nickname (ID)</label>
                                <input
                                  type="text"
                                  placeholder="Optional"
                                  className="fi-input"
                                  value={d.nickname}
                                  onChange={(e) => updateGroupRow(d.key, 'nickname', e.target.value)}
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
                                    value={d.age}
                                    onChange={(e) => updateGroupRow(d.key, 'age', e.target.value)}
                                  />
                                  {dValidAge && (
                                    <span className="shrink-0 text-xs text-stone-500">
                                      {computeAgeCategory(dAge)}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div>
                                <label className="fi-label">Role</label>
                                <CustomSelect
                                  value={d.role}
                                  onChange={(val) =>
                                    updateGroupRow(d.key, 'role', val as DelegateRole)
                                  }
                                  options={DELEGATE_ROLES.map((r) => ({
                                    value: r.value,
                                    label: r.label,
                                  }))}
                                  ariaLabel={`Role for delegate ${idx + 1}`}
                                />
                              </div>
                            </div>

                            <div className="mt-3">
                              <label className="fi-label">
                                Registration category <span className="text-rose-600">*</span>
                              </label>
                              <CategoryPicker
                                compact
                                value={d.category ?? ''}
                                age={d.age.trim() && Number(d.age) > 0 ? Number(d.age) : null}
                                required
                                onChange={(val) => {
                                  updateGroupRow(d.key, 'category', val);
                                  updateGroupRow(d.key, 'isPk', val === 'pk');
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      onClick={addGroupRow}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-stone-300 bg-white py-2.5 text-xs font-semibold text-stone-700 transition hover:border-amber-400 hover:bg-amber-50/40"
                    >
                      <Plus className="h-4 w-4" />
                      Add Another Delegate
                    </button>
                  </div>
                )}

                {/* Step 3: Payment & Proof */}
                {step === 3 && (
                  <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
                    <h2 className="text-base font-semibold text-stone-900">
                      Contact &amp; Payment
                    </h2>
                    <p className="mb-4 text-xs text-stone-500">
                      {regMode === 'group'
                        ? `Enter one shared GCash or bank transaction for all ${delegateCount} delegates.`
                        : 'Provide your GCash or bank transaction reference and payment screenshot.'}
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
                            {regMode === 'group' ? 'Total Amount Paid (PHP)' : 'Amount Paid (PHP)'} ·{' '}
                            {regMode === 'group'
                              ? `${delegateCount} × ${formatCurrency(preRegFee)} = ${formatCurrency(expectedGroupTotal)}`
                              : `Rate: ${formatCurrency(preRegFee)}`}
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            placeholder={String(expectedGroupTotal)}
                            className="fi-input tabular-nums"
                            value={amountPaid}
                            onChange={(e) => {
                              setAmountTouched(true);
                              setAmountPaid(e.target.value);
                            }}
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
                </div>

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
                    <button type="button" onClick={handleNext} className="fi-btn-primary px-6 py-2.5">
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
                        {submitting
                          ? 'Submitting...'
                          : regMode === 'group'
                            ? `Submit ${delegateCount} Delegates`
                            : 'Submit Pre-Registration'}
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

      <footer className="mx-auto flex max-w-5xl items-center justify-between px-4 py-6 text-[11px] text-stone-400 sm:px-6">
        <span>NEMD Alliance Youth · {eventName}</span>
        <Link to="/login" className="transition hover:text-stone-600">
          Staff
        </Link>
      </footer>
    </div>
  );
};
