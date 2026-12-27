import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  History,
  LayoutGrid,
  Plus,
  RotateCcw,
  Table2,
  Trash2,
  User,
  UserPlus,
  Users,
} from 'lucide-react';
import { isFeeExempt } from '../utils/fees';
import { api, ApiError } from '../api/client';
import { enqueueOfflineSubmission, isOfflineOrNetworkError } from '../utils/offlineSync';
import type { DelegateRole, EventSettings, RegistrationType } from '../types';
import { DELEGATE_ROLES } from '../types';
import {
  OrgCascadeSelect,
  type OrgSelectionMeta,
} from '../components/ui/OrgCascadeSelect';
import { CustomSelect } from '../components/ui/CustomSelect';
import { CategoryPicker } from '../components/ui/CategoryPicker';
import { categoryAgeError, categoryOptions, categoryShort, type DelegateCategory } from '../utils/categories';
import { AgeCategoryBadge, PkBadge, RoleBadge } from '../components/ui/Badges';
import { LiveIdCardPreview } from '../components/delegates/LiveIdCardPreview';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { computeAgeCategory, formatCurrency } from '../utils/format';

interface DelegateDraft {
  key: string;
  first_name: string;
  last_name: string;
  middle_name: string;
  suffix: string;
  nickname: string;
  age: string;
  role: DelegateRole;
  is_pk: boolean;
  category: string;
  concerns: string;
  registration_type: RegistrationType;
  amount_paid: string;
  fee_note: string;
  include_food: boolean;
  feeDirty?: boolean;
  collapsed?: boolean;
}

interface SavedLastOrg {
  zoneId: string;
  circuitId: string;
  churchId: string;
  zoneName: string;
  circuitName: string;
  churchName: string;
}

const LAST_ORG_STORAGE_KEY = 'zoneid_last_selected_org';
const DELEGATE_DRAFT_KEY = 'sidlak_delegate_wizard_draft_v1';

interface DelegateWizardDraft {
  mode: 'individual' | 'group';
  wizardStep: 1 | 2 | 3;
  groupView: 'cards' | 'table';
  org: { zoneId: string; circuitId: string; churchId: string };
  orgMeta: OrgSelectionMeta;
  single: DelegateDraft;
  group: DelegateDraft[];
}

function loadDelegateDraft(): DelegateWizardDraft | null {
  try {
    const raw = localStorage.getItem(DELEGATE_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DelegateWizardDraft;
    // Drafts saved before categories existed have no category field.
    parsed.single = {
      ...parsed.single,
      category: parsed.single.category ?? '',
      include_food: parsed.single.include_food ?? true,
    };
    parsed.group = (parsed.group ?? []).map((d) => ({
      ...d,
      category: d.category ?? '',
      include_food: d.include_food ?? true,
    }));
    return parsed;
  } catch {
    return null;
  }
}
const SUFFIX_OPTIONS = ['', 'Jr.', 'Sr.', 'II', 'III', 'IV', 'V'];
const CONCERN_CHIPS = ['NA', 'Asthma', 'Food Allergy', 'Hypertension', 'Maintenance Meds'];

function createEmptyDraft(defaults?: Partial<Omit<DelegateDraft, 'key'>>): DelegateDraft {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    first_name: '',
    last_name: '',
    middle_name: '',
    suffix: '',
    nickname: '',
    age: '',
    role: 'delegate',
    is_pk: false,
    category: '',
    concerns: '',
    registration_type: 'onsite',
    amount_paid: '750',
    fee_note: '',
    include_food: true,
    feeDirty: false,
    collapsed: false,
    ...defaults,
  };
}

function isDraftEmpty(d: DelegateDraft): boolean {
  return (
    !d.first_name.trim() &&
    !d.last_name.trim() &&
    !d.middle_name.trim() &&
    !d.nickname.trim() &&
    !d.age.trim()
  );
}

function isDraftValid(d: DelegateDraft): boolean {
  const ageNum = Number(d.age);
  return (
    Boolean(d.first_name.trim()) &&
    Boolean(d.last_name.trim()) &&
    Boolean(d.age.trim()) &&
    ageNum >= 1 &&
    ageNum <= 120
  );
}

function normalizedIdentity(d: DelegateDraft): string {
  if (!d.first_name.trim() || !d.last_name.trim()) return '';
  return `${d.last_name.trim().toLowerCase()}|${d.first_name.trim().toLowerCase()}|${d.suffix.trim().toLowerCase()}`;
}

function loadLastOrg(): SavedLastOrg | null {
  try {
    const raw = localStorage.getItem(LAST_ORG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedLastOrg;
    if (parsed.zoneId && parsed.circuitId && parsed.churchId && parsed.churchName) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export const CreateDelegatePage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canToggleFood = Boolean(user?.is_admin || user?.can_toggle_food);
  const toast = useToast();
  const [initialDraft] = useState<DelegateWizardDraft | null>(() => loadDelegateDraft());

  const [mode, setMode] = useState<'individual' | 'group'>(initialDraft?.mode ?? 'individual');
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(initialDraft?.wizardStep ?? 1);
  const [groupView, setGroupView] = useState<'cards' | 'table'>(initialDraft?.groupView ?? 'cards');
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
  const [lastOrg, setLastOrg] = useState<SavedLastOrg | null>(() => loadLastOrg());

  const [single, setSingle] = useState<DelegateDraft>(() => initialDraft?.single ?? createEmptyDraft());
  const [group, setGroup] = useState<DelegateDraft[]>(() =>
    initialDraft?.group && initialDraft.group.length > 0
      ? initialDraft.group
      : [createEmptyDraft(), createEmptyDraft()]
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitAction, setSubmitAction] = useState<'summary' | 'another'>('summary');
  const [sessionCount, setSessionCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [eventSettings, setEventSettings] = useState<EventSettings | null>(null);

  const singleFirstNameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.settings.get().then(setEventSettings).catch(() => {});
  }, []);

  // Persist wizard draft across step switches and page reloads
  useEffect(() => {
    try {
      const draft: DelegateWizardDraft = {
        mode,
        wizardStep,
        groupView,
        org,
        orgMeta,
        single,
        group,
      };
      localStorage.setItem(DELEGATE_DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // ignore storage quota errors
    }
  }, [mode, wizardStep, groupView, org, orgMeta, single, group]);

  const onsiteFee = eventSettings?.onsite_fee ?? 750;
  const preRegFee = eventSettings?.pre_reg_fee ?? 720;

  const getStandardFee = useCallback(
    (regType: RegistrationType, role: string) =>
      isFeeExempt(role) ? 0 : regType === 'pre_registration' ? preRegFee : onsiteFee,
    [onsiteFee, preRegFee]
  );

  // Auto-populate unmodified drafts when eventSettings loads asynchronously
  useEffect(() => {
    if (!eventSettings) return;
    setSingle((prev) =>
      prev.feeDirty
        ? prev
        : {
            ...prev,
            amount_paid: String(
              prev.registration_type === 'pre_registration'
                ? eventSettings.pre_reg_fee
                : eventSettings.onsite_fee
            ),
          }
    );
    setGroup((prev) =>
      prev.map((d) =>
        d.feeDirty
          ? d
          : {
              ...d,
              amount_paid: String(
                d.registration_type === 'pre_registration'
                  ? eventSettings.pre_reg_fee
                  : eventSettings.onsite_fee
              ),
            }
      )
    );
  }, [eventSettings]);

  // Keep the fee in step with the role: exempt roles are always 0.
  useEffect(() => {
    const sync = <T extends { role: string; registration_type: RegistrationType; amount_paid: string; feeDirty?: boolean }>(d: T): T => {
      const std = String(getStandardFee(d.registration_type, d.role));
      if (isFeeExempt(d.role)) {
        return d.amount_paid === '0' ? d : { ...d, amount_paid: '0', feeDirty: false };
      }
      return d.feeDirty || d.amount_paid === std ? d : { ...d, amount_paid: std };
    };
    setSingle((prev) => sync(prev));
    setGroup((prev) => {
      const next = prev.map(sync);
      return next.some((d, i) => d !== prev[i]) ? next : prev;
    });
  }, [single, group, getStandardFee]);

  const orgReady = Boolean(org.zoneId && org.circuitId && org.churchId);

  const handleMetaChange = useCallback((meta: OrgSelectionMeta) => {
    setOrgMeta((prev) =>
      prev.zoneName === meta.zoneName &&
      prev.circuitName === meta.circuitName &&
      prev.churchName === meta.churchName
        ? prev
        : meta
    );
  }, []);

  const persistLastOrg = useCallback(() => {
    if (!orgReady || !orgMeta.churchName) return;
    const payload: SavedLastOrg = {
      zoneId: org.zoneId,
      circuitId: org.circuitId,
      churchId: org.churchId,
      zoneName: orgMeta.zoneName,
      circuitName: orgMeta.circuitName,
      churchName: orgMeta.churchName,
    };
    try {
      localStorage.setItem(LAST_ORG_STORAGE_KEY, JSON.stringify(payload));
      setLastOrg(payload);
    } catch {
      // ignore storage quota errors
    }
  }, [org, orgMeta, orgReady]);

  const updateGroupItem = (
    key: string,
    patch: Partial<Omit<DelegateDraft, 'key'>>
  ) => {
    setGroup((prev) =>
      prev.map((item) => (item.key === key ? { ...item, ...patch } : item))
    );
  };

  const addGroupItems = useCallback(
    (count = 1) => {
      setGroup((prev) => [
        ...prev,
        ...Array.from({ length: count }, () =>
          createEmptyDraft({
            registration_type: 'onsite',
            amount_paid: String(onsiteFee),
            fee_note: '',
            feeDirty: false,
          })
        ),
      ]);
    },
    [onsiteFee]
  );

  const duplicateGroupItem = (item: DelegateDraft) => {
    const clone = createEmptyDraft({
      last_name: item.last_name,
      role: item.role,
      is_pk: item.is_pk,
      category: item.category,
      concerns: item.concerns,
      registration_type: 'onsite',
      amount_paid: String(onsiteFee),
      fee_note: '',
      feeDirty: false,
    });
    setGroup((prev) => {
      const idx = prev.findIndex((i) => i.key === item.key);
      if (idx === -1) return [...prev, clone];
      const next = [...prev];
      next.splice(idx + 1, 0, clone);
      return next;
    });
    toast.info('Row cloned', 'Copied last name, role, and concerns for quick family entry.');
  };

  const removeGroupItem = (key: string) => {
    setGroup((prev) => (prev.length > 1 ? prev.filter((i) => i.key !== key) : prev));
  };

  const clearEmptyGroupRows = () => {
    setGroup((prev) => {
      const nonEmpty = prev.filter((i) => !isDraftEmpty(i));
      return nonEmpty.length > 0
        ? nonEmpty
        : [
            createEmptyDraft({
              registration_type: 'onsite',
              amount_paid: String(onsiteFee),
              fee_note: '',
              feeDirty: false,
            }),
          ];
    });
  };

  // Keyboard shortcut: Ctrl+Enter adds a delegate row in Group mode
  useEffect(() => {
    if (mode !== 'group') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        addGroupItems(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, addGroupItems]);

  // Detect duplicate delegates inside the current group batch
  const duplicateKeys = useMemo(() => {
    const seen = new Map<string, string[]>();
    for (const item of group) {
      const id = normalizedIdentity(item);
      if (!id) continue;
      const arr = seen.get(id) || [];
      arr.push(item.key);
      seen.set(id, arr);
    }
    const dups = new Set<string>();
    for (const keys of seen.values()) {
      if (keys.length > 1) {
        keys.forEach((k) => dups.add(k));
      }
    }
    return dups;
  }, [group]);

  // Live batch telemetry
  const batchStats = useMemo(() => {
    const valid = group.filter(isDraftValid);
    const empty = group.filter(isDraftEmpty);
    const pkCount = group.filter((d) => d.is_pk).length;
    const pastors = group.filter((d) => d.role === 'pastor').length;
    return {
      total: group.length,
      validCount: valid.length,
      emptyCount: empty.length,
      pkCount,
      pastors,
      duplicateCount: duplicateKeys.size,
    };
  }, [group, duplicateKeys]);

  const singleValid = isDraftValid(single);
  const singleStandardFee = getStandardFee(single.registration_type, single.role);
  const singleEstimatedAmount = useMemo(() => {
    const parsed =
      single.amount_paid.trim() !== ''
        ? Number(single.amount_paid)
        : singleStandardFee;
    return Number.isNaN(parsed) || parsed < 0 ? singleStandardFee : parsed;
  }, [single.amount_paid, singleStandardFee]);

  const groupEstimatedTotal = useMemo(() => {
    const nonEmpty = group.filter((d) => !isDraftEmpty(d));
    const targetRows = nonEmpty.length > 0 ? nonEmpty : group;
    return targetRows.reduce((sum, d) => {
      const standardFee = getStandardFee(d.registration_type, d.role);
      const parsed =
        d.amount_paid.trim() !== '' ? Number(d.amount_paid) : standardFee;
      return sum + (Number.isNaN(parsed) || parsed < 0 ? standardFee : parsed);
    }, 0);
  }, [group, getStandardFee]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!orgReady) {
      setError('Please assign a Zone, Circuit, and Church in Step 1 first.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (mode === 'individual') {
      if (
        single.amount_paid.trim() !== '' &&
        (Number.isNaN(Number(single.amount_paid)) || Number(single.amount_paid) < 0)
      ) {
        setError('Please enter a valid non-negative Amount Paid.');
        return;
      }
    }

    if (mode === 'individual') {
      const problem = categoryAgeError(single.category, Number(single.age));
      if (problem) {
        setError(problem);
        return;
      }
    }

    if (mode === 'group') {
      const groupProblemIdx = group.findIndex(
        (d) => !isDraftEmpty(d) && categoryAgeError(d.category, Number(d.age))
      );
      if (groupProblemIdx !== -1) {
        setError(
          `Delegate #${groupProblemIdx + 1}: ${categoryAgeError(group[groupProblemIdx].category, Number(group[groupProblemIdx].age))}`
        );
        return;
      }
      if (duplicateKeys.size > 0) {
        setError(
          'Your batch contains duplicate delegate names. Please resolve highlighted rows before submitting.'
        );
        return;
      }
      const nonEmpty = group.filter((d) => !isDraftEmpty(d));
      if (nonEmpty.length === 0) {
        setError('Please enter at least one delegate before submitting.');
        return;
      }
      const invalidIdx = nonEmpty.findIndex((d) => !isDraftValid(d));
      if (invalidIdx !== -1) {
        setError(
          `Delegate #${invalidIdx + 1} is missing required fields (First Name, Last Name, and valid Age).`
        );
        return;
      }
      const badFeeIdx = nonEmpty.findIndex(
        (d) =>
          d.amount_paid.trim() !== '' &&
          (Number.isNaN(Number(d.amount_paid)) || Number(d.amount_paid) < 0)
      );
      if (badFeeIdx !== -1) {
        setError(
          `Delegate #${badFeeIdx + 1} has an invalid Amount Paid. Enter 0 or a positive amount.`
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      persistLastOrg();

      if (mode === 'individual') {
        const standardFee = getStandardFee(single.registration_type, single.role);
        const resolvedAmount =
          single.amount_paid.trim() !== ''
            ? Number(single.amount_paid)
            : standardFee;

        const created = await api.delegates.create({
          zone_id: Number(org.zoneId),
          circuit_id: Number(org.circuitId),
          church_id: Number(org.churchId),
          first_name: single.first_name.trim(),
          last_name: single.last_name.trim(),
          middle_name: single.middle_name.trim() || null,
          suffix: single.suffix.trim(),
          nickname: single.nickname.trim() || null,
          age: Number(single.age),
          role: single.role,
          is_pk: single.is_pk,
          category: (single.category || null) as DelegateCategory | null,
          concerns: single.concerns.trim() || 'NA',
          registration_type: single.registration_type,
          amount_paid: resolvedAmount,
          fee_note: single.fee_note.trim() || null,
          include_food: canToggleFood ? single.include_food : true,
        });

        if (submitAction === 'another') {
          setSessionCount((c) => c + 1);
          toast.success(
            'Saved! Ready for next delegate',
            `${created.first_name} ${created.last_name} registered under ${orgMeta.churchName || 'selected church'}.`
          );
          setSingle(
            createEmptyDraft({
              registration_type: 'onsite',
              amount_paid: String(onsiteFee),
              fee_note: '',
              feeDirty: false,
            })
          );
          setWizardStep(2);
          setTimeout(() => singleFirstNameRef.current?.focus(), 40);
        } else {
          toast.success(
            'Delegate registered!',
            `${created.first_name} ${created.last_name} added.`
          );
          try {
            localStorage.removeItem(DELEGATE_DRAFT_KEY);
          } catch {
            // ignore
          }
          navigate(`/delegates/summary?ids=${created.id}`);
        }
      } else {
        const activeRows = group.filter((d) => !isDraftEmpty(d));
        const res = await api.delegates.createBatch({
          zone_id: Number(org.zoneId),
          circuit_id: Number(org.circuitId),
          church_id: Number(org.churchId),
          delegates: activeRows.map((d) => {
            const standardFee = getStandardFee(d.registration_type, d.role);
            const resolvedAmount =
              d.amount_paid.trim() !== '' ? Number(d.amount_paid) : standardFee;
            return {
              first_name: d.first_name.trim(),
              last_name: d.last_name.trim(),
              middle_name: d.middle_name.trim() || null,
              suffix: d.suffix.trim(),
              nickname: d.nickname.trim() || null,
              age: Number(d.age),
              role: d.role,
              is_pk: d.is_pk,
              category: (d.category || null) as DelegateCategory | null,
              concerns: d.concerns.trim() || 'NA',
              registration_type: d.registration_type,
              amount_paid: resolvedAmount,
              fee_note: d.fee_note.trim() || null,
              include_food: canToggleFood ? (d.include_food ?? true) : true,
            };
          }),
        });
        const ids = res.created.map((d) => d.id).join(',');
        toast.success(
          'Group delegation registered!',
          `Successfully registered ${res.count} delegate(s) for ${orgMeta.churchName || 'selected church'}.`
        );
        try {
          localStorage.removeItem(DELEGATE_DRAFT_KEY);
        } catch {
          // ignore
        }
        navigate(`/delegates/summary?ids=${ids}`);
      }
    } catch (err) {
      if (isOfflineOrNetworkError(err)) {
        try {
          if (mode === 'individual') {
            const standardFee = getStandardFee(single.registration_type, single.role);
            const resolvedAmount =
              single.amount_paid.trim() !== '' ? Number(single.amount_paid) : standardFee;
            const payload = {
              zone_id: Number(org.zoneId),
              circuit_id: Number(org.circuitId),
              church_id: Number(org.churchId),
              first_name: single.first_name.trim(),
              last_name: single.last_name.trim(),
              middle_name: single.middle_name.trim() || null,
              suffix: single.suffix.trim(),
              nickname: single.nickname.trim() || null,
              age: Number(single.age),
              role: single.role,
              is_pk: single.is_pk,
              category: (single.category || null) as DelegateCategory | null,
              concerns: single.concerns.trim() || 'NA',
              registration_type: single.registration_type,
              amount_paid: resolvedAmount,
              fee_note: single.fee_note.trim() || null,
              include_food: canToggleFood ? single.include_food : true,
            };
            await enqueueOfflineSubmission({
              kind: 'delegate',
              payload,
              label: `${payload.first_name} ${payload.last_name}`,
              summary: `${orgMeta.churchName || 'Delegate'} · ${formatCurrency(resolvedAmount)}`,
            });
            setSessionCount((c) => c + 1);
            toast.success(
              'Saved offline (queued for sync)',
              `${payload.first_name} ${payload.last_name} will sync automatically when online.`
            );
            setSingle(
              createEmptyDraft({
                registration_type: 'onsite',
                amount_paid: String(onsiteFee),
                fee_note: '',
                feeDirty: false,
              })
            );
            setWizardStep(submitAction === 'another' ? 2 : 1);
            if (submitAction !== 'another') {
              try {
                localStorage.removeItem(DELEGATE_DRAFT_KEY);
              } catch {
                // ignore
              }
            }
          } else {
            const activeRows = group.filter((d) => !isDraftEmpty(d));
            const payload = {
              zone_id: Number(org.zoneId),
              circuit_id: Number(org.circuitId),
              church_id: Number(org.churchId),
              delegates: activeRows.map((d) => {
                const standardFee = getStandardFee(d.registration_type, d.role);
                const resolvedAmount =
                  d.amount_paid.trim() !== '' ? Number(d.amount_paid) : standardFee;
                return {
                  first_name: d.first_name.trim(),
                  last_name: d.last_name.trim(),
                  middle_name: d.middle_name.trim() || null,
                  suffix: d.suffix.trim(),
                  nickname: d.nickname.trim() || null,
                  age: Number(d.age),
                  role: d.role,
                  is_pk: d.is_pk,
                  category: (d.category || null) as DelegateCategory | null,
                  concerns: d.concerns.trim() || 'NA',
                  registration_type: d.registration_type,
                  amount_paid: resolvedAmount,
                  fee_note: d.fee_note.trim() || null,
                  include_food: canToggleFood ? (d.include_food ?? true) : true,
                };
              }),
            };
            await enqueueOfflineSubmission({
              kind: 'delegate_batch',
              payload,
              label: `${activeRows.length} delegates (${orgMeta.churchName || 'Group'})`,
              summary: `${formatCurrency(groupEstimatedTotal)}`,
            });
            setSessionCount((c) => c + activeRows.length);
            toast.success(
              'Group saved offline (queued for sync)',
              `${activeRows.length} delegate(s) will sync automatically when online.`
            );
            setGroup([createEmptyDraft(), createEmptyDraft()]);
            setWizardStep(1);
            try {
              localStorage.removeItem(DELEGATE_DRAFT_KEY);
            } catch {
              // ignore
            }
          }
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        } catch {
          setError('Unable to save registration offline. Please check browser storage.');
          return;
        }
      }
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Failed to register delegate(s). Please check all fields.';
      setError(msg);
      if (err instanceof ApiError && err.status === 409) {
        toast.error('Duplicate Delegate Detected', msg);
      } else {
        toast.error('Registration Error', msg);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSubmitting(false);
    }
  };

  const applyConcernChip = (
    current: string,
    chip: string,
    onPatch: (patch: Partial<Omit<DelegateDraft, 'key'>>) => void
  ) => {
    if (chip === 'NA') {
      onPatch({ concerns: 'NA' });
      return;
    }
    const cleaned = current.trim();
    if (!cleaned || cleaned.toLowerCase() === 'na') {
      onPatch({ concerns: chip });
      return;
    }
    const parts = cleaned.split(',').map((p) => p.trim()).filter(Boolean);
    if (parts.some((p) => p.toLowerCase() === chip.toLowerCase())) {
      const remaining = parts.filter((p) => p.toLowerCase() !== chip.toLowerCase());
      onPatch({ concerns: remaining.join(', ') });
    } else {
      onPatch({ concerns: [...parts, chip].join(', ') });
    }
  };

  const renderStepBadge = (stepNum: number, done: boolean) => (
    <div
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold transition ${
        done
          ? 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-600/20'
          : 'bg-amber-100 text-amber-800 ring-1 ring-amber-600/20'
      }`}
    >
      {done ? <Check className="h-4 w-4" /> : stepNum}
    </div>
  );

  return (
    <div className="space-y-5 pb-24">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <Link
            to="/delegates"
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-amber-600"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Delegates
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold tracking-tight text-amber-950">
              Register Delegates
            </h1>
            {sessionCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                <CheckCircle2 className="h-3 w-3" />
                {sessionCount} registered this session
              </span>
            )}
          </div>
          <p className="mt-0.5 text-sm text-slate-500">
            Register walk-in delegates individually or batch-enter an entire church delegation.
          </p>
        </div>

        {/* Segmented Mode Toggle */}
        <div className="inline-flex self-start rounded-xl border border-slate-200/90 bg-white p-1 shadow-sm sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setMode('individual');
              setError(null);
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
              mode === 'individual'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <User className="h-4 w-4" />
            Individual
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('group');
              setError(null);
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
              mode === 'group'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <Users className="h-4 w-4" />
            Group Delegation
            {mode === 'group' && (
              <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                {group.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Multi-Step Progress Bar */}
      <nav aria-label="Registration steps" className="rounded-xl border border-stone-200 bg-white px-4 py-3 shadow-sm">
        <ol className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
          {[
            { id: 1 as const, label: 'Church & District' },
            { id: 2 as const, label: mode === 'group' ? 'Group Delegates' : 'Delegate Info' },
            { id: 3 as const, label: 'Payment & Review' },
          ].map((s, idx) => {
            const active = wizardStep === s.id;
            const done = wizardStep > s.id;
            const clickable = s.id <= wizardStep || (s.id === 2 && orgReady);
            return (
              <li key={s.id} className="flex flex-1 items-center gap-2">
                <button
                  type="button"
                  disabled={!clickable}
                  onClick={() => {
                    if (!clickable) return;
                    setError(null);
                    setWizardStep(s.id);
                  }}
                  className={`flex items-center gap-2 text-xs font-medium transition sm:text-sm ${
                    clickable ? 'cursor-pointer' : 'cursor-default opacity-50'
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                      done
                        ? 'bg-emerald-600 text-white'
                        : active
                          ? 'bg-amber-600 text-white'
                          : 'border border-stone-300 bg-white text-stone-500'
                    }`}
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : s.id}
                  </span>
                  <span className={active ? 'font-semibold text-stone-900' : done ? 'text-emerald-700' : 'text-stone-500'}>
                    {s.label}
                  </span>
                </button>
                {idx < 2 && <div className={`hidden h-px flex-1 sm:block ${done ? 'bg-emerald-300' : 'bg-stone-200'}`} />}
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Error Banner */}
      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-800 shadow-sm">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div className="flex-1">
            <p className="font-semibold">Unable to complete registration</p>
            <p className="mt-0.5 text-rose-700">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs font-semibold text-rose-500 hover:text-rose-700"
          >
            Dismiss
          </button>
        </div>
      )}

      <form id="register-delegates-form" onSubmit={handleSubmit} className="space-y-6">
        <div key={wizardStep} className="animate-step-in">
        {/* STEP 1: Shared Church & District Assignment */}
        {wizardStep === 1 && (
        <section className="fi-card p-6">
          <div className="mb-5 flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              {renderStepBadge(1, orgReady)}
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Church &amp; District Assignment
                </h2>
                <p className="text-xs text-slate-500">
                  {mode === 'group'
                    ? 'Search any church directly or pick Zone → Circuit → Church for the whole delegation.'
                    : 'Search any church directly to auto-fill all 3 fields, or pick by Zone.'}
                </p>
              </div>
            </div>

            {/* One-Click "Use Last Church" Shortcut */}
            {lastOrg && org.churchId !== lastOrg.churchId && (
              <button
                type="button"
                onClick={() =>
                  setOrg({
                    zoneId: lastOrg.zoneId,
                    circuitId: lastOrg.circuitId,
                    churchId: lastOrg.churchId,
                  })
                }
                className="inline-flex items-center gap-1.5 self-start rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 sm:self-auto"
              >
                <History className="h-3.5 w-3.5 text-amber-600" />
                <span className="max-w-[220px] truncate">
                  Reuse: {lastOrg.churchName}
                </span>
              </button>
            )}
          </div>

          <OrgCascadeSelect
            zoneId={org.zoneId}
            circuitId={org.circuitId}
            churchId={org.churchId}
            onChange={setOrg}
            onMetaChange={handleMetaChange}
            enableQuickSearch
            showZonePills
            required
          />
        </section>
        )}

        {/* STEP 2: INDIVIDUAL MODE */}
        {wizardStep === 2 && mode === 'individual' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Form Card */}
            <section className="fi-card p-6 lg:col-span-8">
              <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-4">
                <div className="flex items-center gap-3">
                  {renderStepBadge(2, singleValid)}
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Delegate Information
                    </h2>
                    <p className="text-xs text-slate-500">
                      Fill in personal details — the ID card preview updates live as you type.
                    </p>
                  </div>
                </div>
                {single.age && Number(single.age) > 0 && (
                  <AgeCategoryBadge category={computeAgeCategory(Number(single.age))} />
                )}
              </div>

              <div className="space-y-5">
                {/* Row 1: Full Name */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="fi-label">
                      First Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      ref={singleFirstNameRef}
                      type="text"
                      required
                      placeholder="e.g. Juan"
                      className="fi-input"
                      value={single.first_name}
                      onChange={(e) =>
                        setSingle((p) => ({ ...p, first_name: e.target.value }))
                      }
                    />
                  </div>
                  <div>
                    <label className="fi-label">Middle Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Santos"
                      className="fi-input"
                      value={single.middle_name}
                      onChange={(e) =>
                        setSingle((p) => ({ ...p, middle_name: e.target.value }))
                      }
                    />
                  </div>
                  <div>
                    <label className="fi-label">
                      Last Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Dela Cruz"
                      className="fi-input"
                      value={single.last_name}
                      onChange={(e) =>
                        setSingle((p) => ({ ...p, last_name: e.target.value }))
                      }
                    />
                  </div>
                </div>

                {/* Row 2: Nickname, Suffix, Age */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-sm font-medium text-slate-700">
                        Nickname
                      </label>
                      <span className="text-[11px] text-slate-400">Shown on ID</span>
                    </div>
                    <input
                      type="text"
                      placeholder={single.first_name.trim() || 'e.g. Juan'}
                      className="fi-input"
                      value={single.nickname}
                      onChange={(e) =>
                        setSingle((p) => ({ ...p, nickname: e.target.value }))
                      }
                    />
                  </div>
                  <div>
                    <label className="fi-label">Suffix</label>
                    <CustomSelect
                      value={single.suffix}
                      onChange={(val) => setSingle((p) => ({ ...p, suffix: val }))}
                      options={[
                        { value: '', label: 'None' },
                        ...SUFFIX_OPTIONS.filter(Boolean).map((s) => ({
                          value: s,
                          label: s,
                        })),
                      ]}
                      ariaLabel="Suffix"
                    />
                  </div>
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-sm font-medium text-slate-700">
                        Age <span className="text-rose-500">*</span>
                      </label>
                      {single.age && Number(single.age) > 0 && (
                        <span className="text-[11px] font-semibold text-emerald-700">
                          {computeAgeCategory(Number(single.age))}
                        </span>
                      )}
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={120}
                      required
                      placeholder="e.g. 19"
                      className="fi-input"
                      value={single.age}
                      onChange={(e) =>
                        setSingle((p) => ({ ...p, age: e.target.value }))
                      }
                    />
                  </div>
                </div>

                {/* Row 3: Event Role Pills + PK Switch */}
                <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-12">
                  <div className="sm:col-span-8">
                    <label className="fi-label">Event Role</label>
                    <div className="flex flex-wrap gap-2">
                      {DELEGATE_ROLES.map((r) => {
                        const active = single.role === r.value;
                        return (
                          <button
                            key={r.value}
                            type="button"
                            onClick={() =>
                              setSingle((p) => ({ ...p, role: r.value }))
                            }
                            className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                              active
                                ? 'border-amber-600 bg-amber-50 text-amber-900 ring-2 ring-amber-500/20'
                                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {r.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                </div>

                <div>
                  <label className="fi-label">Registration category</label>
                  <CategoryPicker
                    value={single.category}
                    age={single.age.trim() ? Number(single.age) : null}
                    onChange={(val) =>
                      setSingle((p) => ({
                        ...p,
                        category: val,
                        is_pk: val === 'pk' ? true : val === '' && p.category === 'pk' ? false : p.is_pk,
                      }))
                    }
                  />
                </div>

                {/* Row 4: Medical / Dietary Concerns + Quick Chips */}
                <div>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <label className="text-sm font-medium text-slate-700">
                      Medical / Dietary Concerns
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {CONCERN_CHIPS.map((chip) => {
                        const selected =
                          chip === 'NA'
                            ? single.concerns.trim().toLowerCase() === 'na'
                            : single.concerns
                                .toLowerCase()
                                .includes(chip.toLowerCase());
                        return (
                          <button
                            key={chip}
                            type="button"
                            onClick={() =>
                              applyConcernChip(single.concerns, chip, (patch) =>
                                setSingle((p) => ({ ...p, ...patch }))
                              )
                            }
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                              selected
                                ? 'bg-amber-600 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-amber-50 hover:text-amber-800'
                            }`}
                          >
                            {chip === 'NA' ? 'None (NA)' : `+ ${chip}`}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <input
                    type="text"
                    placeholder="Type any allergy, medication, or leave blank for NA"
                    className="fi-input"
                    value={single.concerns}
                    onChange={(e) =>
                      setSingle((p) => ({ ...p, concerns: e.target.value }))
                    }
                  />
                </div>
              </div>
            </section>

            {/* Right Sticky Preview Column */}
            <aside className="lg:col-span-4">
              <div className="lg:sticky lg:top-20">
                <LiveIdCardPreview
                  firstName={single.first_name}
                  middleName={single.middle_name}
                  lastName={single.last_name}
                  suffix={single.suffix}
                  nickname={single.nickname}
                  age={single.age}
                  role={single.role}
                  isPk={single.is_pk}
                  concerns={single.concerns}
                  zoneName={orgMeta.zoneName}
                  circuitName={orgMeta.circuitName}
                  churchName={orgMeta.churchName}
                  orgReady={orgReady}
                />
              </div>
            </aside>
          </div>
        )}

        {/* STEP 2: GROUP DELEGATION MODE */}
        {wizardStep === 2 && mode === 'group' && (
          <section className="space-y-4">
            {/* Group Header + Live Telemetry + View Switcher */}
            <div className="fi-card flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                {renderStepBadge(
                  2,
                  batchStats.validCount > 0 &&
                    batchStats.validCount === batchStats.total - batchStats.emptyCount &&
                    batchStats.duplicateCount === 0
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900">
                      Group Delegation
                    </h2>
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                      {batchStats.validCount}/{batchStats.total} Ready
                    </span>
                    {batchStats.pkCount > 0 && (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-600/20">
                        {batchStats.pkCount} PK
                      </span>
                    )}
                    {batchStats.pastors > 0 && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                        {batchStats.pastors} Pastor{batchStats.pastors === 1 ? '' : 's'}
                      </span>
                    )}
                    {batchStats.duplicateCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-700">
                        <AlertTriangle className="h-3 w-3" />
                        Duplicate name in batch
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Press <kbd className="rounded border border-slate-200 bg-slate-100 px-1 py-0.5 font-mono text-[10px]">Ctrl+Enter</kbd> to add a row quickly, or switch to Quick Table for spreadsheet-speed entry.
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-nowrap">
                {/* Cards vs Quick Table View Toggle */}
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                  <button
                    type="button"
                    onClick={() => setGroupView('cards')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                      groupView === 'cards'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    Cards
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroupView('table')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                      groupView === 'table'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Table2 className="h-3.5 w-3.5" />
                    Quick Table
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => addGroupItems(1)}
                  className="fi-btn-secondary whitespace-nowrap py-1.5 px-2.5 text-xs"
                >
                  <Plus className="h-3.5 w-3.5 text-amber-600" />
                  Add 1
                </button>
                <button
                  type="button"
                  onClick={() => addGroupItems(5)}
                  className="fi-btn-secondary whitespace-nowrap py-1.5 px-2.5 text-xs"
                >
                  <Plus className="h-3.5 w-3.5 text-amber-600" />
                  Add 5
                </button>
                {batchStats.emptyCount > 0 && batchStats.total > 1 && (
                  <button
                    type="button"
                    onClick={clearEmptyGroupRows}
                    title="Remove empty rows"
                    className="whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                  >
                    Trim ({batchStats.emptyCount})
                  </button>
                )}
              </div>
            </div>

            {/* CARDS VIEW */}
            {groupView === 'cards' ? (
              <div className="space-y-3.5">
                {group.map((item, idx) => {
                  const isDup = duplicateKeys.has(item.key);
                  const valid = isDraftValid(item);
                  const parsedAge = Number(item.age);
                  const displayName =
                    item.first_name.trim() || item.last_name.trim()
                      ? `${item.first_name.trim()} ${item.last_name.trim()}`.trim()
                      : '';

                  return (
                    <div
                      key={item.key}
                      className={`fi-card overflow-hidden transition ${
                        isDup
                          ? 'border-rose-300 ring-2 ring-rose-500/20'
                          : valid
                            ? 'border-emerald-200/80'
                            : ''
                      }`}
                    >
                      {/* Card Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/50 px-5 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                              isDup
                                ? 'bg-rose-100 text-rose-700'
                                : valid
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {valid && !isDup ? (
                              <Check className="h-3.5 w-3.5" />
                            ) : (
                              idx + 1
                            )}
                          </span>
                          <span className="text-sm font-bold text-slate-800">
                            {displayName || `Delegate #${idx + 1}`}
                          </span>
                          {item.age && parsedAge > 0 && (
                            <AgeCategoryBadge
                              category={computeAgeCategory(parsedAge)}
                            />
                          )}
                          <RoleBadge role={item.role} />
                          {item.is_pk && <PkBadge isPk />}
                          {isDup && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                              <AlertTriangle className="h-3 w-3" />
                              Duplicate in batch
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => duplicateGroupItem(item)}
                            title="Clone last name, role, and concerns into a new row"
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-white hover:text-amber-700"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Clone</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateGroupItem(item.key, {
                                collapsed: !item.collapsed,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-white hover:text-slate-800"
                            title={item.collapsed ? 'Expand' : 'Collapse'}
                          >
                            {item.collapsed ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronUp className="h-4 w-4" />
                            )}
                          </button>
                          {group.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeGroupItem(item.key)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-600 transition hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">Remove</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Card Body */}
                      {!item.collapsed && (
                        <div className="space-y-4 p-5">
                          {/* Row 1: Name fields */}
                          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
                            <div className="sm:col-span-3">
                              <label className="fi-label">
                                First Name <span className="text-rose-500">*</span>
                              </label>
                              <input
                                type="text"
                                required={!isDraftEmpty(item)}
                                placeholder="Juan"
                                className="fi-input"
                                value={item.first_name}
                                onChange={(e) =>
                                  updateGroupItem(item.key, {
                                    first_name: e.target.value,
                                  })
                                }
                              />
                            </div>
                            <div className="sm:col-span-3">
                              <label className="fi-label">
                                Last Name <span className="text-rose-500">*</span>
                              </label>
                              <input
                                type="text"
                                required={!isDraftEmpty(item)}
                                placeholder="Dela Cruz"
                                className="fi-input"
                                value={item.last_name}
                                onChange={(e) =>
                                  updateGroupItem(item.key, {
                                    last_name: e.target.value,
                                  })
                                }
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="fi-label">Middle Name</label>
                              <input
                                type="text"
                                placeholder="Santos"
                                className="fi-input"
                                value={item.middle_name}
                                onChange={(e) =>
                                  updateGroupItem(item.key, {
                                    middle_name: e.target.value,
                                  })
                                }
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="fi-label">Suffix</label>
                              <CustomSelect
                                value={item.suffix}
                                onChange={(val) =>
                                  updateGroupItem(item.key, { suffix: val })
                                }
                                options={[
                                  { value: '', label: 'None' },
                                  ...SUFFIX_OPTIONS.filter(Boolean).map((s) => ({
                                    value: s,
                                    label: s,
                                  })),
                                ]}
                                ariaLabel="Suffix"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="fi-label">Nickname</label>
                              <input
                                type="text"
                                placeholder={item.first_name.trim() || 'Juan'}
                                className="fi-input"
                                value={item.nickname}
                                onChange={(e) =>
                                  updateGroupItem(item.key, {
                                    nickname: e.target.value,
                                  })
                                }
                              />
                            </div>
                          </div>

                          {/* Row 2: Age, Role, Concerns, PK Switch */}
                          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
                            <div className="sm:col-span-2">
                              <label className="fi-label">
                                Age <span className="text-rose-500">*</span>
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={120}
                                required={!isDraftEmpty(item)}
                                placeholder="19"
                                className="fi-input"
                                value={item.age}
                                onChange={(e) =>
                                  updateGroupItem(item.key, { age: e.target.value })
                                }
                              />
                            </div>
                            <div className="sm:col-span-3">
                              <label className="fi-label">Role</label>
                              <CustomSelect
                                value={item.role}
                                onChange={(val) =>
                                  updateGroupItem(item.key, {
                                    role: val as DelegateRole,
                                  })
                                }
                                options={DELEGATE_ROLES.map((r) => ({
                                  value: r.value,
                                  label: r.label,
                                }))}
                                ariaLabel="Role"
                              />
                            </div>
                            <div className="sm:col-span-4">
                              <label className="fi-label">
                                Medical / Dietary Concerns
                              </label>
                              <input
                                type="text"
                                placeholder="NA if none"
                                className="fi-input"
                                value={item.concerns}
                                onChange={(e) =>
                                  updateGroupItem(item.key, {
                                    concerns: e.target.value,
                                  })
                                }
                              />
                            </div>
                            <div className="sm:col-span-3">
                              <label className="fi-label">Category</label>
                              <CustomSelect
                                value={item.category}
                                onChange={(val) =>
                                  updateGroupItem(item.key, {
                                    category: val,
                                    is_pk: val === 'pk' ? true : item.category === 'pk' ? false : item.is_pk,
                                  })
                                }
                                options={categoryOptions()}
                                ariaLabel="Category"
                              />
                            </div>
                          </div>

                          {/* Row 3: Fee & Note */}
                          <div className="grid grid-cols-1 gap-3.5 rounded-lg border border-amber-200/60 bg-amber-50/30 p-3 sm:grid-cols-12">
                            <div className="sm:col-span-3">
                              <label className="fi-label">Registration Type</label>
                              <CustomSelect
                                value={item.registration_type}
                                onChange={(val) => {
                                  const nextType = val as RegistrationType;
                                  const nextStd = getStandardFee(nextType, item.role);
                                  updateGroupItem(item.key, {
                                    registration_type: nextType,
                                    amount_paid: item.feeDirty
                                      ? item.amount_paid
                                      : String(nextStd),
                                  });
                                }}
                                options={[
                                  { value: 'onsite', label: 'On-Site' },
                                  { value: 'pre_registration', label: 'Pre-Registration' },
                                ]}
                                ariaLabel="Registration Type"
                              />
                            </div>
                            <div className="sm:col-span-4">
                              <div className="mb-1.5 flex items-center justify-between gap-1">
                                <label className="text-sm font-medium text-slate-700">
                                  Amount Paid (PHP)
                                </label>
                                {item.amount_paid.trim() !== '' &&
                                Number(item.amount_paid) !==
                                  getStandardFee(item.registration_type, item.role) ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateGroupItem(item.key, {
                                        amount_paid: String(
                                          getStandardFee(item.registration_type, item.role)
                                        ),
                                        feeDirty: false,
                                      })
                                    }
                                    className="text-[11px] font-semibold text-amber-700 hover:text-amber-900"
                                  >
                                    Reset ({formatCurrency(getStandardFee(item.registration_type, item.role))})
                                  </button>
                                ) : (
                                  <span className="text-[11px] text-stone-400">
                                    Std: {formatCurrency(getStandardFee(item.registration_type, item.role))}
                                  </span>
                                )}
                              </div>
                              <div className="relative">
                                <span className="pointer-events-none absolute left-3 top-2 text-sm font-semibold text-stone-400">
                                  ₱
                                </span>
                                <input
                                  type="number"
                                  step="0.01"
                                  min={0}
                                  placeholder={String(getStandardFee(item.registration_type, item.role))}
                                  className="fi-input pl-7 tabular-nums"
                                  value={item.amount_paid}
                                  onChange={(e) =>
                                    updateGroupItem(item.key, {
                                      amount_paid: e.target.value,
                                      feeDirty: true,
                                    })
                                  }
                                />
                              </div>
                            </div>
                            <div className="sm:col-span-5">
                              <label className="fi-label">Fee Note / Remarks</label>
                              <input
                                type="text"
                                placeholder="Optional: e.g. Discounted / Hangyo"
                                className="fi-input"
                                value={item.fee_note}
                                onChange={(e) =>
                                  updateGroupItem(item.key, { fee_note: e.target.value })
                                }
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              /* QUICK TABLE (SPREADSHEET) VIEW */
              <div className="fi-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="min-w-[1080px] w-full divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="w-8 px-2 py-2.5 text-center">#</th>
                        <th className="px-1.5 py-2.5">
                          First Name <span className="text-rose-500">*</span>
                        </th>
                        <th className="px-1.5 py-2.5">
                          Last Name <span className="text-rose-500">*</span>
                        </th>
                        <th className="w-24 px-1.5 py-2.5">Middle</th>
                        <th className="w-20 px-1.5 py-2.5">Suffix</th>
                        <th className="w-24 px-1.5 py-2.5">Nickname</th>
                        <th className="w-16 px-1.5 py-2.5">
                          Age <span className="text-rose-500">*</span>
                        </th>
                        <th className="w-32 px-1.5 py-2.5">Role</th>
                        <th className="w-32 px-1 py-2.5 text-left">Category</th>
                        <th className="w-28 px-1.5 py-2.5">Concerns</th>
                        <th className="w-24 px-1.5 py-2.5">Amount (₱)</th>
                        <th className="w-32 px-1.5 py-2.5">Fee Note</th>
                        <th className="w-16 px-2 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {group.map((item, idx) => {
                        const isDup = duplicateKeys.has(item.key);
                        const valid = isDraftValid(item);
                        return (
                          <tr
                            key={item.key}
                            className={
                              isDup
                                ? 'bg-rose-50/70'
                                : valid
                                  ? 'bg-emerald-50/20'
                                  : ''
                            }
                          >
                            <td className="px-3 py-2 text-center font-bold text-slate-500">
                              {isDup ? (
                                <span title="Duplicate in batch">
                                  <AlertTriangle className="mx-auto h-4 w-4 text-rose-600" />
                                </span>
                              ) : (
                                idx + 1
                              )}
                            </td>
                            <td className="px-1.5 py-2">
                              <input
                                type="text"
                                placeholder="Juan"
                                className="fi-input py-1.5 text-xs"
                                value={item.first_name}
                                onChange={(e) =>
                                  updateGroupItem(item.key, {
                                    first_name: e.target.value,
                                  })
                                }
                              />
                            </td>
                            <td className="px-1.5 py-2">
                              <input
                                type="text"
                                placeholder="Dela Cruz"
                                className="fi-input py-1.5 text-xs"
                                value={item.last_name}
                                onChange={(e) =>
                                  updateGroupItem(item.key, {
                                    last_name: e.target.value,
                                  })
                                }
                              />
                            </td>
                            <td className="px-1.5 py-2">
                              <input
                                type="text"
                                placeholder="Santos"
                                className="fi-input py-1.5 text-xs"
                                value={item.middle_name}
                                onChange={(e) =>
                                  updateGroupItem(item.key, {
                                    middle_name: e.target.value,
                                  })
                                }
                              />
                            </td>
                            <td className="px-1.5 py-2">
                              <CustomSelect
                                size="xs"
                                value={item.suffix}
                                onChange={(val) =>
                                  updateGroupItem(item.key, { suffix: val })
                                }
                                menuMinWidth={100}
                                options={[
                                  { value: '', label: '—' },
                                  ...SUFFIX_OPTIONS.filter(Boolean).map((s) => ({
                                    value: s,
                                    label: s,
                                  })),
                                ]}
                                ariaLabel="Suffix"
                              />
                            </td>
                            <td className="px-1.5 py-2">
                              <input
                                type="text"
                                placeholder={item.first_name.trim() || 'Nick'}
                                className="fi-input py-1.5 text-xs"
                                value={item.nickname}
                                onChange={(e) =>
                                  updateGroupItem(item.key, {
                                    nickname: e.target.value,
                                  })
                                }
                              />
                            </td>
                            <td className="px-1.5 py-2">
                              <input
                                type="number"
                                min={1}
                                max={120}
                                placeholder="19"
                                className="fi-input py-1.5 text-xs"
                                value={item.age}
                                onChange={(e) =>
                                  updateGroupItem(item.key, { age: e.target.value })
                                }
                              />
                            </td>
                            <td className="px-1.5 py-2">
                              <CustomSelect
                                size="xs"
                                value={item.role}
                                onChange={(val) =>
                                  updateGroupItem(item.key, {
                                    role: val as DelegateRole,
                                  })
                                }
                                menuMinWidth={165}
                                options={DELEGATE_ROLES.map((r) => ({
                                  value: r.value,
                                  label: r.label,
                                }))}
                                ariaLabel="Role"
                              />
                            </td>
                            <td className="px-1.5 py-2">
                              <CustomSelect
                                size="xs"
                                value={item.category}
                                onChange={(val) =>
                                  updateGroupItem(item.key, {
                                    category: val,
                                    is_pk: val === 'pk' ? true : item.category === 'pk' ? false : item.is_pk,
                                  })
                                }
                                menuMinWidth={200}
                                options={categoryOptions()}
                                ariaLabel="Category"
                              />
                            </td>
                            <td className="px-1.5 py-2">
                              <input
                                type="text"
                                placeholder="NA"
                                className="fi-input py-1.5 text-xs"
                                value={item.concerns}
                                onChange={(e) =>
                                  updateGroupItem(item.key, {
                                    concerns: e.target.value,
                                  })
                                }
                              />
                            </td>
                            <td className="px-1.5 py-2">
                              <input
                                type="number"
                                step="0.01"
                                min={0}
                                placeholder={String(getStandardFee(item.registration_type, item.role))}
                                className="fi-input py-1.5 text-xs tabular-nums"
                                value={item.amount_paid}
                                onChange={(e) =>
                                  updateGroupItem(item.key, {
                                    amount_paid: e.target.value,
                                    feeDirty: true,
                                  })
                                }
                              />
                            </td>
                            <td className="px-1.5 py-2">
                              <input
                                type="text"
                                placeholder="Hangyo / note"
                                className="fi-input py-1.5 text-xs"
                                value={item.fee_note}
                                onChange={(e) =>
                                  updateGroupItem(item.key, {
                                    fee_note: e.target.value,
                                  })
                                }
                              />
                            </td>
                            <td className="px-2 py-2 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => duplicateGroupItem(item)}
                                  title="Clone row"
                                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-amber-600"
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                </button>
                                {group.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => removeGroupItem(item.key)}
                                    title="Remove row"
                                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Add Row Dropzone */}
            <button
              type="button"
              onClick={() => addGroupItems(1)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-white/70 py-3.5 text-sm font-semibold text-slate-600 transition hover:border-amber-400 hover:bg-amber-50/50 hover:text-amber-800"
            >
              <Plus className="h-4 w-4" />
              Add Delegate #{group.length + 1}
              <span className="ml-1 hidden rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-400 sm:inline">
                Ctrl+Enter
              </span>
            </button>
          </section>
        )}

        {/* STEP 3: PAYMENT & REVIEW */}
        {wizardStep === 3 && mode === 'individual' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="fi-card space-y-5 p-6 lg:col-span-8">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div className="flex items-center gap-3">
                  {renderStepBadge(3, true)}
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Payment &amp; Final Review
                    </h2>
                    <p className="text-xs text-slate-500">
                      Confirm registration fee, override if discounted (hangyo), and review details.
                    </p>
                  </div>
                </div>
              </div>

              {/* Registration Fee & Override */}
              <div className="rounded-xl border border-amber-200/70 bg-amber-50/35 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-900">
                      Registration Fee &amp; Remarks
                    </h3>
                    <p className="text-[11px] text-stone-500">
                      Auto-filled from event settings; override if discounted or hangyo.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {single.amount_paid.trim() !== '' &&
                    Number(single.amount_paid) !== singleStandardFee ? (
                      <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900 ring-1 ring-amber-400/50">
                        Custom Rate
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-600/20">
                        Standard {formatCurrency(singleStandardFee)}
                      </span>
                    )}
                    {(single.feeDirty ||
                      (single.amount_paid.trim() !== '' &&
                        Number(single.amount_paid) !== singleStandardFee)) && (
                      <button
                        type="button"
                        onClick={() =>
                          setSingle((p) => ({
                            ...p,
                            amount_paid: String(singleStandardFee),
                            feeDirty: false,
                          }))
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-800 transition hover:bg-amber-50"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset to {formatCurrency(singleStandardFee)}
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="fi-label">Registration Type</label>
                    <CustomSelect
                      value={single.registration_type}
                      onChange={(val) => {
                        const nextType = val as RegistrationType;
                        const nextStd = getStandardFee(nextType, single.role);
                        setSingle((p) => ({
                          ...p,
                          registration_type: nextType,
                          amount_paid: p.feeDirty ? p.amount_paid : String(nextStd),
                        }));
                      }}
                      options={[
                        { value: 'onsite', label: `On-Site (${formatCurrency(onsiteFee)})` },
                        {
                          value: 'pre_registration',
                          label: `Pre-Registration (${formatCurrency(preRegFee)})`,
                        },
                      ]}
                      ariaLabel="Registration Type"
                    />
                  </div>
                  <div>
                    <label className="fi-label">Amount Paid (PHP)</label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3 top-2 text-sm font-semibold text-stone-400">
                        ₱
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        placeholder={String(singleStandardFee)}
                        className="fi-input pl-7 tabular-nums"
                        value={single.amount_paid}
                        onChange={(e) =>
                          setSingle((p) => ({
                            ...p,
                            amount_paid: e.target.value,
                            feeDirty: true,
                          }))
                        }
                      />
                    </div>
                  </div>
                  <div>
                    <label className="fi-label">Fee Note / Remarks</label>
                    <input
                      type="text"
                      placeholder="e.g. Discounted / Hangyo"
                      className="fi-input"
                      value={single.fee_note}
                      onChange={(e) =>
                        setSingle((p) => ({ ...p, fee_note: e.target.value }))
                      }
                    />
                  </div>
                </div>

                {canToggleFood && (
                  <div className="mt-4 flex flex-col justify-between gap-2 rounded-lg border border-amber-200/80 bg-white px-3.5 py-2.5 sm:flex-row sm:items-center">
                    <div>
                      <p className="text-xs font-semibold text-stone-800">
                        Meal / Food Availment (Registration Table)
                      </p>
                      <p className="text-[11px] text-stone-500">
                        Uncheck if delegate is registering without food included.
                      </p>
                    </div>
                    <div className="inline-flex rounded-lg border border-stone-200 bg-stone-50 p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setSingle((p) => ({ ...p, include_food: true }))}
                        className={`rounded-md px-3 py-1 font-semibold transition ${
                          single.include_food
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'text-stone-600 hover:text-stone-900'
                        }`}
                      >
                        With Food
                      </button>
                      <button
                        type="button"
                        onClick={() => setSingle((p) => ({ ...p, include_food: false }))}
                        className={`rounded-md px-3 py-1 font-semibold transition ${
                          !single.include_food
                            ? 'bg-amber-600 text-white shadow-sm'
                            : 'text-stone-600 hover:text-stone-900'
                        }`}
                      >
                        No Food
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Clean Review Details */}
              <div className="grid grid-cols-1 gap-4 rounded-xl border border-stone-200 bg-stone-50/60 p-4 text-sm sm:grid-cols-2">
                <div>
                  <p className="text-xs text-stone-500">Delegate</p>
                  <p className="font-semibold text-stone-900">
                    {[single.first_name, single.middle_name, single.last_name, single.suffix]
                      .filter(Boolean)
                      .join(' ')}
                  </p>
                  <p className="text-xs text-stone-500">
                    Age {single.age} · {single.role}{single.category ? ` · ${categoryShort(single.category)}` : single.is_pk ? ' · PK' : ''}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-stone-500">Church Assignment</p>
                  <p className="font-semibold text-stone-900">{orgMeta.churchName}</p>
                  <p className="text-xs text-stone-500">
                    {orgMeta.zoneName} · {orgMeta.circuitName}
                  </p>
                </div>
              </div>
            </section>

            <aside className="lg:col-span-4">
              <div className="lg:sticky lg:top-20">
                <LiveIdCardPreview
                  firstName={single.first_name}
                  middleName={single.middle_name}
                  lastName={single.last_name}
                  suffix={single.suffix}
                  nickname={single.nickname}
                  age={single.age}
                  role={single.role}
                  isPk={single.is_pk}
                  concerns={single.concerns}
                  zoneName={orgMeta.zoneName}
                  circuitName={orgMeta.circuitName}
                  churchName={orgMeta.churchName}
                  orgReady={orgReady}
                />
              </div>
            </aside>
          </div>
        )}

        {wizardStep === 3 && mode === 'group' && (
          <section className="fi-card space-y-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-4">
              <div className="flex items-center gap-3">
                {renderStepBadge(3, true)}
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Group Payment &amp; Review ({batchStats.validCount} Delegate{batchStats.validCount === 1 ? '' : 's'})
                  </h2>
                  <p className="text-xs text-slate-500">
                    {orgMeta.churchName} · {orgMeta.zoneName} · {orgMeta.circuitName}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-xs text-stone-500">Total Collection</p>
                <p className="text-xl font-bold tabular-nums text-[#5a3208]">
                  {formatCurrency(groupEstimatedTotal)}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
                <thead className="bg-stone-50 text-xs font-semibold text-stone-500">
                  <tr>
                    <th className="px-4 py-2.5">#</th>
                    <th className="px-4 py-2.5">Delegate Name</th>
                    <th className="px-4 py-2.5">Age / Role</th>
                    <th className="px-4 py-2.5">Type</th>
                    {canToggleFood && <th className="px-4 py-2.5">Food</th>}
                    <th className="px-4 py-2.5 text-right">Amount Paid</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 bg-white">
                  {group
                    .filter((d) => !isDraftEmpty(d))
                    .map((d, idx) => {
                      const amt =
                        d.amount_paid.trim() !== ''
                          ? Number(d.amount_paid)
                          : getStandardFee(d.registration_type, d.role);
                      return (
                        <tr key={d.key}>
                          <td className="px-4 py-2.5 text-xs text-stone-400">{idx + 1}</td>
                          <td className="px-4 py-2.5 font-medium text-stone-900">
                            {[d.first_name, d.middle_name, d.last_name, d.suffix]
                              .filter(Boolean)
                              .join(' ')}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-stone-600">
                            {d.age} · {d.role}{d.category ? ` · ${categoryShort(d.category)}` : d.is_pk ? ' · PK' : ''}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-stone-600">
                            {d.registration_type === 'pre_registration' ? 'Pre-Reg' : 'On-Site'}
                          </td>
                          {canToggleFood && (
                            <td className="px-4 py-2.5">
                              <button
                                type="button"
                                onClick={() =>
                                  updateGroupItem(d.key, {
                                    include_food: !(d.include_food ?? true),
                                  })
                                }
                                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold transition ${
                                  d.include_food !== false
                                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20 hover:bg-emerald-100'
                                    : 'bg-amber-100 text-amber-900 ring-1 ring-amber-500/30 hover:bg-amber-200'
                                }`}
                              >
                                {d.include_food !== false ? 'With Food' : 'No Food'}
                              </button>
                            </td>
                          )}
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-stone-900">
                            {formatCurrency(amt)}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </section>
        )}
        </div>
      </form>

      {/* Sticky Bottom Action Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-20 border-t border-slate-200/90 bg-white/95 shadow-[0_-4px_20px_-6px_rgba(15,23,42,0.08)] backdrop-blur-md transition-[left] duration-300 ease-out lg:left-[var(--sidebar-width,0px)]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          {/* Left Context Status */}
          <div className="hidden items-center gap-2.5 text-xs text-slate-600 md:flex">
            <Building2
              className={`h-4 w-4 ${orgReady ? 'text-emerald-600' : 'text-slate-400'}`}
            />
            {orgReady && orgMeta.churchName ? (
              <span>
                Assigning to{' '}
                <strong className="font-semibold text-slate-900">
                  {orgMeta.churchName}
                </strong>
                {mode === 'group' ? (
                  <span className="ml-2 text-slate-500 tabular-nums">
                    · {batchStats.validCount} ready · Est.{' '}
                    <strong className="font-semibold text-stone-800">
                      {formatCurrency(groupEstimatedTotal)}
                    </strong>
                  </span>
                ) : (
                  <span className="ml-2 text-slate-500 tabular-nums">
                    · Fee:{' '}
                    <strong className="font-semibold text-stone-800">
                      {formatCurrency(singleEstimatedAmount)}
                    </strong>
                  </span>
                )}
              </span>
            ) : (
              <span className="font-medium text-amber-700">
                Select a church in Step 1 · On-site rate: {formatCurrency(onsiteFee)}
              </span>
            )}
          </div>

          {/* Right Action Buttons */}
          <div className="ml-auto flex flex-wrap items-center gap-2.5">
            {wizardStep === 1 ? (
              <>
                <Link to="/delegates" className="fi-btn-secondary py-2">
                  Cancel
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    if (!orgReady) {
                      setError('Please select a Zone, Circuit, and Church first.');
                      return;
                    }
                    setError(null);
                    setWizardStep(2);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="fi-btn-primary px-5 py-2"
                >
                  Continue
                  <ArrowRight className="h-4 w-4" />
                </button>
              </>
            ) : wizardStep === 2 ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setWizardStep(1);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="fi-btn-secondary py-2"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
                {mode === 'group' && (
                  <button
                    type="button"
                    onClick={() => addGroupItems(1)}
                    className="fi-btn-secondary py-2 text-xs sm:text-sm"
                  >
                    <Plus className="h-4 w-4 text-amber-600" />
                    Add Delegate
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    if (mode === 'individual') {
                      if (!singleValid) {
                        setError('Please enter First Name, Last Name, and a valid Age (1-120).');
                        return;
                      }
                      const problem = categoryAgeError(single.category, Number(single.age));
                      if (problem) {
                        setError(problem);
                        return;
                      }
                    } else {
                      if (duplicateKeys.size > 0) {
                        setError('Your batch contains duplicate delegate names. Please resolve highlighted rows.');
                        return;
                      }
                      const nonEmpty = group.filter((d) => !isDraftEmpty(d));
                      if (nonEmpty.length === 0) {
                        setError('Please enter at least one delegate before continuing.');
                        return;
                      }
                      const invalidIdx = nonEmpty.findIndex((d) => !isDraftValid(d));
                      if (invalidIdx !== -1) {
                        setError(`Delegate #${invalidIdx + 1} is missing required fields (First Name, Last Name, and valid Age).`);
                        return;
                      }
                      const groupProblemIdx = nonEmpty.findIndex((d) =>
                        Boolean(categoryAgeError(d.category, Number(d.age)))
                      );
                      if (groupProblemIdx !== -1) {
                        const target = nonEmpty[groupProblemIdx];
                        setError(
                          `Delegate #${groupProblemIdx + 1}: ${categoryAgeError(target.category, Number(target.age))}`
                        );
                        return;
                      }
                    }
                    setWizardStep(3);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="fi-btn-primary px-5 py-2"
                >
                  Payment &amp; Review
                  <ArrowRight className="h-4 w-4" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setWizardStep(2);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="fi-btn-secondary py-2"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>

                {mode === 'individual' && (
                  <button
                    type="submit"
                    form="register-delegates-form"
                    disabled={submitting || !orgReady}
                    onClick={() => setSubmitAction('another')}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900 shadow-sm transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <UserPlus className="h-4 w-4 text-amber-700" />
                    Save &amp; Add Another
                  </button>
                )}

                <button
                  type="submit"
                  form="register-delegates-form"
                  disabled={
                    submitting ||
                    !orgReady ||
                    (mode === 'group' && batchStats.duplicateCount > 0)
                  }
                  onClick={() => setSubmitAction('summary')}
                  className="fi-btn-primary px-5 py-2"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {submitting
                    ? 'Registering...'
                    : mode === 'individual'
                      ? 'Complete Registration'
                      : `Register ${
                          batchStats.validCount > 0 ? batchStats.validCount : group.length
                        } Delegate${
                          (batchStats.validCount || group.length) === 1 ? '' : 's'
                        }`}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
