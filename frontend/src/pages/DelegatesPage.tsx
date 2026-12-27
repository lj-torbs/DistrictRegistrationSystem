import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CreditCard,
  Download,
  FileSpreadsheet,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { isFeeExempt } from '../utils/fees';
import { api, ApiError } from '../api/client';
import type {
  Church,
  Circuit,
  Delegate,
  DelegateRole,
  DelegateSortKey,
  EventSettings,
  RegistrationType,
  Zone,
} from '../types';
import { DELEGATE_ROLES } from '../types';
import { CustomSelect } from '../components/ui/CustomSelect';
import { CategoryPicker } from '../components/ui/CategoryPicker';
import {
  categoryAgeError,
  categoryInfo,
  categoryOptions,
  categoryShort,
  type DelegateCategory,
} from '../utils/categories';
import { Pagination } from '../components/ui/Pagination';
import { EmptyState } from '../components/ui/EmptyState';
import { Spinner } from '../components/ui/Spinner';
import { Modal } from '../components/ui/Modal';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { OrgCascadeSelect, type OrgSelectionMeta } from '../components/ui/OrgCascadeSelect';
import { LiveIdCardPreview } from '../components/delegates/LiveIdCardPreview';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  computeAgeCategory,
  downloadBlob,
  formatCurrency,
  formatFullName,
  formatRoleLabel,
} from '../utils/format';

const RoleBadge: React.FC<{ role: DelegateRole }> = ({ role }) => {
  if (role === 'delegate') {
    return <span className="text-stone-700">{formatRoleLabel(role)}</span>;
  }
  const tone =
    role === 'pastor'
      ? 'bg-amber-100 text-amber-900 ring-amber-600/20'
      : role === 'working committee'
        ? 'bg-sky-100 text-sky-900 ring-sky-600/20'
        : 'bg-stone-100 text-stone-700 ring-stone-500/20';
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${tone}`}
    >
      {formatRoleLabel(role)}
    </span>
  );
};

const FeeCell: React.FC<{ d: Delegate }> = ({ d }) => {
  const free = !d.amount_paid;
  return (
    <span className="inline-flex max-w-full items-baseline justify-end gap-1.5 tabular-nums">
      {free ? (
        <span
          className="max-w-full truncate rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-600/20"
          title={d.fee_note || 'No fee recorded'}
        >
          No fee{d.fee_note ? ` · ${d.fee_note}` : ''}
        </span>
      ) : (
        <span className="font-medium text-stone-900" title={d.fee_note || undefined}>
          {formatCurrency(d.amount_paid)}
        </span>
      )}
      {d.registration_type === 'pre_registration' && (
        <span className="shrink-0 text-[11px] text-stone-500">pre-reg</span>
      )}
    </span>
  );
};

export const DelegatesPage: React.FC = () => {
  const { user } = useAuth();
  const canToggleFood = Boolean(user?.is_admin || user?.can_toggle_food);
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  // Filter state
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  const [zoneId, setZoneId] = useState(searchParams.get('zone_id') || '');
  const [circuitId, setCircuitId] = useState(searchParams.get('circuit_id') || '');
  const [churchId, setChurchId] = useState(searchParams.get('church_id') || '');
  const [role, setRole] = useState(searchParams.get('role') || '');
  const [isPk, setIsPk] = useState(searchParams.get('is_pk') || '');
  const [foodFilter, setFoodFilter] = useState(searchParams.get('include_food') || '');
  const [categoryFilter, setCategoryFilter] = useState(searchParams.get('category') || '');
  const [feeFilter, setFeeFilter] = useState(searchParams.get('has_fee') || '');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Sorting runs on the server so it applies to every page, not just the one on screen
  const [sortBy, setSortBy] = useState<DelegateSortKey>('newest');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [summary, setSummary] = useState<{
    pastors: number;
    pk: number;
    no_fee: number;
    food_included?: number;
    food_excluded?: number;
  } | null>(null);
  const toggleSort = (key: DelegateSortKey) => {
    if (sortBy === key) {
      setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(key);
      setSortOrder('asc');
    }
    setPage(1);
  };

  // Filter dropdown options
  const [zones, setZones] = useState<Zone[]>([]);
  const [circuits, setCircuits] = useState<Circuit[]>([]);
  const [churches, setChurches] = useState<Church[]>([]);
  const [eventSettings, setEventSettings] = useState<EventSettings | null>(null);

  // Data state
  const [delegates, setDelegates] = useState<Delegate[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Action states
  const [exporting, setExporting] = useState(false);
  const [downloadingIds, setDownloadingIds] = useState<number[]>([]);
  const [bulkPdfLoading, setBulkPdfLoading] = useState(false);

  // Edit modal state
  const [editing, setEditing] = useState<Delegate | null>(null);
  const [editForm, setEditForm] = useState({
    first_name: '',
    last_name: '',
    middle_name: '',
    suffix: '',
    nickname: '',
    age: '',
    role: 'delegate' as DelegateRole,
    is_pk: false,
    category: '',
    concerns: '',
    registration_type: 'onsite' as RegistrationType,
    amount_paid: '',
    fee_note: '',
    include_food: true,
    zoneId: '',
    circuitId: '',
    churchId: '',
  });
  const [editFeeDirty, setEditFeeDirty] = useState(false);
  const [editOrgMeta, setEditOrgMeta] = useState<OrgSelectionMeta>({
    zoneName: '',
    circuitName: '',
    churchName: '',
  });
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete modals
  const [deleteTarget, setDeleteTarget] = useState<Delegate | null>(null);
  const [deletingSingle, setDeletingSingle] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [deletingBulk, setDeletingBulk] = useState(false);

  // Debounce search
  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [search]);

  // Load filter dropdown options & event settings
  useEffect(() => {
    api.zones
      .list()
      .then(setZones)
      .catch(() => {});
    api.settings
      .get()
      .then(setEventSettings)
      .catch(() => {});
  }, []);

  const onsiteFee = eventSettings?.onsite_fee ?? 750;
  const preRegFee = eventSettings?.pre_reg_fee ?? 720;
  const getStandardFee = (regType: RegistrationType, role: string) =>
    isFeeExempt(role) ? 0 : regType === 'pre_registration' ? preRegFee : onsiteFee;

  useEffect(() => {
    api.circuits
      .list(zoneId ? { zone_id: zoneId } : undefined)
      .then(setCircuits)
      .catch(() => setCircuits([]));
  }, [zoneId]);

  useEffect(() => {
    api.churches
      .list({
        zone_id: zoneId || undefined,
        circuit_id: circuitId || undefined,
      })
      .then(setChurches)
      .catch(() => setChurches([]));
  }, [zoneId, circuitId]);

  // Fetch delegates
  const fetchDelegates = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.delegates.list({
        search: debouncedSearch || undefined,
        zone_id: zoneId || undefined,
        circuit_id: circuitId || undefined,
        church_id: churchId || undefined,
        role: role || undefined,
        is_pk: isPk === '' ? undefined : isPk === 'true',
        include_food: foodFilter === '' ? undefined : foodFilter === 'true',
        has_fee: feeFilter === '' ? undefined : feeFilter === 'true',
        category: categoryFilter || undefined,
        sort_by: sortBy,
        order: sortOrder,
        page,
        page_size: pageSize,
      });
      setDelegates(res.items);
      setTotal(res.total);
      setSummary(res.summary ?? null);
    } catch {
      toast.error('Failed to load delegates');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, zoneId, circuitId, churchId, role, isPk, foodFilter, categoryFilter, feeFilter, sortBy, sortOrder, page, pageSize, toast]);

  useEffect(() => {
    fetchDelegates();
  }, [fetchDelegates]);

  const resetFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setZoneId('');
    setCircuitId('');
    setChurchId('');
    setRole('');
    setIsPk('');
    setFoodFilter('');
    setCategoryFilter('');
    setFeeFilter('');
    setPage(1);
    setSearchParams({});
  };

  const hasFilters = Boolean(search || zoneId || circuitId || churchId || role || isPk || foodFilter || categoryFilter || feeFilter);

  // Selection helpers
  const allVisibleSelected =
    delegates.length > 0 && delegates.every((d) => selectedIds.includes(d.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !delegates.some((d) => d.id === id)));
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        delegates.forEach((d) => next.add(d.id));
        return Array.from(next);
      });
    }
  };

  const toggleSelectOne = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  // Exports & PDFs
  const handleExportXlsx = async () => {
    setExporting(true);
    try {
      const blob = await api.delegates.exportXlsx({
        zone_id: zoneId || undefined,
        circuit_id: circuitId || undefined,
        church_id: churchId || undefined,
        role: role || undefined,
      });
      downloadBlob(blob, 'delegates.xlsx');
      toast.success('Excel exported', 'Downloaded delegates.xlsx with active filters.');
    } catch {
      toast.error('Failed to export Excel file');
    } finally {
      setExporting(false);
    }
  };

  const handleSingleIdCard = async (d: Delegate) => {
    setDownloadingIds((prev) => [...prev, d.id]);
    try {
      const blob = await api.delegates.downloadIdCard(d.id);
      const safeName = `${d.last_name}_${d.first_name}`.replace(/\s+/g, '_');
      downloadBlob(blob, `SIDLAK2026_${safeName}.pdf`);
      toast.success('ID Card ready', `Downloaded PDF for ${formatFullName(d)}.`);
    } catch {
      toast.error('Failed to generate ID Card PDF');
    } finally {
      setDownloadingIds((prev) => prev.filter((x) => x !== d.id));
    }
  };

  const handleBulkIdCards = async () => {
    if (selectedIds.length === 0) return;
    setBulkPdfLoading(true);
    try {
      const blob = await api.delegates.downloadBulkIdCards(selectedIds);
      downloadBlob(blob, 'delegate_ids.pdf');
      toast.success(
        'Bulk ID Cards generated',
        `Downloaded PDF for ${selectedIds.length} delegate(s).`
      );
    } catch {
      toast.error('Failed to generate bulk ID Cards PDF');
    } finally {
      setBulkPdfLoading(false);
    }
  };

  // Edit modal
  const openEditModal = (d: Delegate) => {
    setEditing(d);
    setEditError(null);
    const regType: RegistrationType = d.registration_type || 'onsite';
    const stdFee = getStandardFee(regType, d.role);
    const hasCustomAmount =
      d.amount_paid !== null &&
      d.amount_paid !== undefined &&
      Number(d.amount_paid) !== stdFee;
    setEditFeeDirty(hasCustomAmount);
    setEditOrgMeta({
      zoneName: d.zone_name || '',
      circuitName: d.circuit_name || '',
      churchName: d.church_name || '',
    });
    setEditForm({
      first_name: d.first_name,
      last_name: d.last_name,
      middle_name: d.middle_name || '',
      suffix: d.suffix || '',
      nickname: d.nickname || '',
      age: d.age === null ? '' : String(d.age),
      role: d.role,
      is_pk: d.is_pk,
      category: d.category ?? '',
      concerns: d.concerns || '',
      registration_type: regType,
      amount_paid:
        d.amount_paid !== null && d.amount_paid !== undefined
          ? String(d.amount_paid)
          : String(stdFee),
      fee_note: d.fee_note || '',
      include_food: d.include_food !== false,
      zoneId: String(d.zone_id),
      circuitId: String(d.circuit_id),
      churchId: String(d.church_id),
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setEditError(null);

    if (!editForm.zoneId || !editForm.circuitId || !editForm.churchId) {
      setEditError('Please select a Zone, Circuit, and Church.');
      return;
    }

    const trimmedAmount = editForm.amount_paid.trim();
    if (
      trimmedAmount !== '' &&
      (Number.isNaN(Number(trimmedAmount)) || Number(trimmedAmount) < 0)
    ) {
      setEditError('Please enter a valid non-negative Amount Paid.');
      return;
    }

    const categoryProblem = categoryAgeError(editForm.category, editForm.age.trim() ? Number(editForm.age) : null);
    if (categoryProblem) {
      setEditError(categoryProblem);
      return;
    }

    setSavingEdit(true);
    try {
      await api.delegates.update(editing.id, {
        first_name: editForm.first_name.trim(),
        last_name: editForm.last_name.trim(),
        middle_name: editForm.middle_name.trim() || null,
        suffix: editForm.suffix.trim(),
        nickname: editForm.nickname.trim() || null,
        age: editForm.age.trim() ? Number(editForm.age) : null,
        role: editForm.role,
        is_pk: editForm.is_pk,
        category: (editForm.category || null) as DelegateCategory | null,
        concerns: editForm.concerns.trim() || 'NA',
        registration_type: editForm.registration_type,
        amount_paid: trimmedAmount !== '' ? Number(trimmedAmount) : null,
        fee_note: editForm.fee_note.trim() || null,
        ...(canToggleFood ? { include_food: editForm.include_food } : {}),
        zone_id: Number(editForm.zoneId),
        circuit_id: Number(editForm.circuitId),
        church_id: Number(editForm.churchId),
      });
      toast.success('Delegate updated', 'Changes saved successfully.');
      setEditing(null);
      fetchDelegates();
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Failed to update delegate.';
      setEditError(msg);
      if (err instanceof ApiError && err.status === 409) {
        toast.error('Duplicate delegate', msg);
      }
    } finally {
      setSavingEdit(false);
    }
  };

  // Delete single
  const confirmSingleDelete = async () => {
    if (!deleteTarget) return;
    setDeletingSingle(true);
    try {
      await api.delegates.delete(deleteTarget.id);
      toast.success('Delegate removed', `${formatFullName(deleteTarget)} was deleted.`);
      setSelectedIds((prev) => prev.filter((id) => id !== deleteTarget.id));
      setDeleteTarget(null);
      fetchDelegates();
    } catch {
      toast.error('Failed to delete delegate');
    } finally {
      setDeletingSingle(false);
    }
  };

  // Bulk delete
  const confirmBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    setDeletingBulk(true);
    try {
      const res = await api.delegates.bulkDelete(selectedIds);
      toast.success('Delegates deleted', `Removed ${res.deleted} delegate(s).`);
      setSelectedIds([]);
      setBulkDeleteOpen(false);
      fetchDelegates();
    } catch {
      toast.error('Failed to bulk delete delegates');
    } finally {
      setDeletingBulk(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-wide text-amber-950 sm:text-3xl">Delegates</h1>
          <p className="mt-1 text-sm tabular-nums text-stone-600" aria-live="polite">
            <strong className="font-semibold text-stone-900">{total}</strong>{' '}
            {hasFilters ? `delegate${total === 1 ? '' : 's'} match` : `delegate${total === 1 ? '' : 's'}`}
            {summary && (
              <>
                {' · '}
                {summary.pastors} pastor{summary.pastors === 1 ? '' : 's'}
                {' · '}
                {summary.pk} PK
                {' · '}
                {total - summary.no_fee} with fee
                {' · '}
                {summary.no_fee} with no fee
                {typeof summary.food_included === 'number' && (
                  <>
                    {' · '}
                    <span className="font-medium text-emerald-700">
                      {summary.food_included} with food
                    </span>
                    {(summary.food_excluded ?? 0) > 0 && (
                      <>
                        {' · '}
                        <span className="font-medium text-amber-800">
                          {summary.food_excluded} no food
                        </span>
                      </>
                    )}
                  </>
                )}
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportXlsx}
            disabled={exporting}
            className="fi-btn-secondary"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            {exporting ? 'Exporting...' : 'Export Excel'}
          </button>
          <Link to="/delegates/create" className="fi-btn-primary">
            <UserPlus className="h-4 w-4" />
            Add Delegate
          </Link>
        </div>
      </div>

      {/* Filters: one row; circuit appears only once a zone is chosen */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative sm:col-span-2 lg:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, nickname, church..."
              className="fi-input pl-9"
              aria-label="Search delegates"
            />
          </div>

          <div className={zoneId ? 'lg:col-span-2' : 'lg:col-span-3'}>
            <CustomSelect
              value={zoneId}
              onChange={(val) => {
                setZoneId(val);
                setCircuitId('');
                setChurchId('');
                setPage(1);
              }}
              options={[
                { value: '', label: 'All Zones' },
                ...zones.map((z) => ({ value: String(z.id), label: z.zone_name })),
              ]}
              ariaLabel="Filter by Zone"
            />
          </div>

          {zoneId && (
            <div className="lg:col-span-2">
              <CustomSelect
                value={circuitId}
                onChange={(val) => {
                  setCircuitId(val);
                  setChurchId('');
                  setPage(1);
                }}
                options={[
                  { value: '', label: 'All Circuits' },
                  ...circuits.map((c) => ({
                    value: String(c.id),
                    label: c.circuit_name,
                  })),
                ]}
                menuMinWidth={240}
                ariaLabel="Filter by Circuit"
              />
            </div>
          )}

          <div className={zoneId ? 'lg:col-span-2' : 'lg:col-span-3'}>
            <CustomSelect
              value={churchId}
              onChange={(val) => {
                setChurchId(val);
                setPage(1);
              }}
              searchable
              menuMinWidth={280}
              options={[
                { value: '', label: 'All Churches' },
                ...churches.map((ch) => ({
                  value: String(ch.id),
                  label: ch.church_name,
                  sublabel: `${ch.zone_name} · ${ch.circuit_name}`,
                })),
              ]}
              ariaLabel="Filter by Church"
            />
          </div>

          <div className="lg:col-span-2">
            <CustomSelect
              value={role}
              onChange={(val) => {
                setRole(val);
                setPage(1);
              }}
              options={[
                { value: '', label: 'All Roles' },
                ...DELEGATE_ROLES.map((r) => ({ value: r.value, label: r.label })),
              ]}
              ariaLabel="Filter by Role"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-stone-600">Pastor&apos;s Kid</span>
            {[
              { value: '', label: 'All' },
              { value: 'true', label: 'PK only' },
              { value: 'false', label: 'Non-PK' },
            ].map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => {
                  setIsPk(opt.value);
                  setPage(1);
                }}
                aria-pressed={isPk === opt.value}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  isPk === opt.value
                    ? 'bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-600/25'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200/70'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-stone-600">Fee</span>
            {[
              { value: '', label: 'All' },
              { value: 'true', label: 'With fee' },
              { value: 'false', label: 'No fee' },
            ].map((opt) => (
              <button
                key={`fee-${opt.label}`}
                type="button"
                onClick={() => {
                  setFeeFilter(opt.value);
                  setPage(1);
                }}
                aria-pressed={feeFilter === opt.value}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  feeFilter === opt.value
                    ? 'bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-600/25'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200/70'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-stone-600">Food</span>
            {[
              { value: '', label: 'All' },
              { value: 'true', label: 'With Food' },
              { value: 'false', label: 'No Food' },
            ].map((opt) => (
              <button
                key={`food-${opt.label}`}
                type="button"
                onClick={() => {
                  setFoodFilter(opt.value);
                  setPage(1);
                }}
                aria-pressed={foodFilter === opt.value}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  foodFilter === opt.value
                    ? 'bg-emerald-100 text-emerald-900 ring-1 ring-inset ring-emerald-600/25'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200/70'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-stone-600">Category</span>
            <CustomSelect
              size="sm"
              value={categoryFilter}
              onChange={(val) => {
                setCategoryFilter(val);
                setPage(1);
              }}
              options={[{ value: '', label: 'All categories' }, ...categoryOptions().slice(1)]}
              menuMinWidth={220}
              ariaLabel="Filter by category"
            />
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 hover:text-amber-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset filters
            </button>
          )}
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 shadow-sm">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-6 min-w-[1.5rem] items-center justify-center rounded-full bg-amber-600 px-2 text-xs font-bold text-white">
              {selectedIds.length}
            </span>
            <span className="text-sm font-semibold text-amber-950">
              delegate{selectedIds.length === 1 ? '' : 's'} selected
            </span>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-xs font-medium text-amber-700 underline hover:text-amber-900"
            >
              Clear
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleBulkIdCards}
              disabled={bulkPdfLoading}
              className="fi-btn-primary py-1.5 text-xs"
            >
              <CreditCard className="h-3.5 w-3.5" />
              {bulkPdfLoading ? 'Generating PDF...' : 'Download ID Cards (PDF)'}
            </button>
            <button
              type="button"
              onClick={() => setBulkDeleteOpen(true)}
              className="fi-btn-danger py-1.5 text-xs"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Selected
            </button>
          </div>
        </div>
      )}

      {/* Delegates list */}
      <div className="fi-card">
        {loading ? (
          <Spinner label="Loading delegates..." />
        ) : delegates.length === 0 ? (
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title="No delegates found"
            description={
              hasFilters
                ? 'Try adjusting or clearing your active search and filter criteria.'
                : 'Start by registering your first delegate or approving a pre-registration.'
            }
            action={
              hasFilters ? (
                <button type="button" onClick={resetFilters} className="fi-btn-secondary">
                  Clear Filters
                </button>
              ) : (
                <Link to="/delegates/create" className="fi-btn-primary">
                  <UserPlus className="h-4 w-4" />
                  Register Delegate
                </Link>
              )
            }
          />
        ) : (
          <>
            {/* Phones: one card per delegate */}
            <ul className="divide-y divide-amber-200/50 min-[1400px]:hidden">
              {delegates.map((d) => {
                const checked = selectedIds.includes(d.id);
                const pdfBusy = downloadingIds.includes(d.id);
                return (
                  <li key={d.id} className={`flex gap-3 px-4 py-3.5 ${checked ? 'bg-amber-50/50' : ''}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelectOne(d.id)}
                      className="mt-1 h-4 w-4 shrink-0 rounded border-stone-300 text-amber-600 focus:ring-amber-500"
                      aria-label={`Select ${formatFullName(d)}`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-semibold text-stone-900">{formatFullName(d)}</span>
                        {d.nickname && <span className="text-sm text-stone-500">&ldquo;{d.nickname}&rdquo;</span>}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-stone-600">
                        <span className="tabular-nums">{d.age === null ? 'Age not set' : `${d.age} yrs`}</span>
                        <RoleBadge role={d.role} />
                        {d.category ? (
                          <span className="text-xs font-semibold text-amber-700">{categoryShort(d.category)}</span>
                        ) : (
                          d.is_pk && <span className="text-xs font-semibold text-amber-700">PK</span>
                        )}
                      </div>
                      <p className="mt-1 text-sm text-stone-700">{d.church_name}</p>
                      <p className="text-xs text-stone-500">
                        {d.zone_name} · {d.circuit_name}
                      </p>
                      {d.concerns && d.concerns !== 'NA' && (
                        <p className="mt-1 text-xs text-stone-500">Concerns: {d.concerns}</p>
                      )}
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <FeeCell d={d} />
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleSingleIdCard(d)}
                            disabled={pdfBusy}
                            className="fi-btn-secondary px-2.5 py-1.5 text-xs"
                          >
                            <Download className="h-3.5 w-3.5" />
                            {pdfBusy ? '...' : 'ID card'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(d)}
                            aria-label={`Edit ${formatFullName(d)}`}
                            className="rounded-lg p-2 text-stone-500 hover:bg-stone-100"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(d)}
                            aria-label={`Delete ${formatFullName(d)}`}
                            className="rounded-lg p-2 text-stone-500 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Wide screens: compact one-line rows, sortable, sticky header */}
            <div className="hidden min-[1400px]:block">
              <table className="w-full table-fixed text-left text-sm">
                <colgroup>
                  <col className="w-12" />
                  <col className="w-[28%]" />
                  <col className="w-16" />
                  <col className="w-40" />
                  <col />
                  <col className="w-32" />
                  <col className="w-40" />
                </colgroup>
                <thead className="sticky top-16 z-10 bg-white text-xs font-semibold text-stone-600 shadow-[0_1px_0_0_rgb(var(--c-amber-200)/0.6)]">
                  <tr>
                    <th className="w-10 rounded-tl-3xl px-4 py-3">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAll}
                        className="h-4 w-4 rounded border-stone-300 text-amber-600 focus:ring-amber-500"
                        aria-label="Select all delegates on page"
                      />
                    </th>
                    {(
                      [
                        ['name', 'Delegate', 'text-left'],
                        ['age', 'Age', 'text-left'],
                        ['role', 'Role', 'text-left'],
                        ['church', 'Church', 'text-left'],
                        ['fee', 'Fee', 'text-right'],
                      ] as [DelegateSortKey, string, string][]
                    ).map(([key, label, align]) => (
                      <th
                        key={key}
                        className={`px-3 py-3 ${align}`}
                        aria-sort={
                          sortBy === key ? (sortOrder === 'asc' ? 'ascending' : 'descending') : 'none'
                        }
                      >
                        <button
                          type="button"
                          onClick={() => toggleSort(key)}
                          className={`inline-flex items-center gap-1 rounded font-semibold transition hover:text-amber-800 ${
                            sortBy === key ? 'text-amber-900' : ''
                          }`}
                        >
                          {label}
                          {sortBy === key ? (
                            sortOrder === 'asc' ? (
                              <ArrowUp className="h-3.5 w-3.5" />
                            ) : (
                              <ArrowDown className="h-3.5 w-3.5" />
                            )
                          ) : (
                            <ArrowUpDown className="h-3.5 w-3.5 opacity-40" />
                          )}
                        </button>
                      </th>
                    ))}
                    <th className="rounded-tr-3xl px-4 py-3 text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-amber-200/40">
                  {delegates.map((d) => {
                    const checked = selectedIds.includes(d.id);
                    const pdfBusy = downloadingIds.includes(d.id);
                    return (
                      <tr
                        key={d.id}
                        className={`transition hover:bg-amber-50/40 ${checked ? 'bg-amber-50/60' : ''}`}
                      >
                        <td className="px-4 py-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelectOne(d.id)}
                            className="h-4 w-4 rounded border-stone-300 text-amber-600 focus:ring-amber-500"
                            aria-label={`Select ${formatFullName(d)}`}
                          />
                        </td>
                        <td className="overflow-hidden px-3 py-2">
                          <div className="flex items-baseline gap-2">
                            <span className="truncate font-semibold text-stone-900">{formatFullName(d)}</span>
                            {d.nickname && (
                              <span className="shrink-0 text-xs text-stone-500">&ldquo;{d.nickname}&rdquo;</span>
                            )}
                            {(d.category || d.is_pk) && (
                              <span
                                className="shrink-0 rounded bg-amber-100 px-1.5 text-[11px] font-bold text-amber-900"
                                title={categoryInfo(d.category)?.label ?? "Pastor's kid"}
                              >
                                {d.category ? categoryShort(d.category) : 'PK'}
                              </span>
                            )}
                            {d.include_food === false && (
                              <span
                                className="shrink-0 rounded bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-900"
                                title="Registered without food"
                              >
                                No Food
                              </span>
                            )}
                            {d.concerns && d.concerns !== 'NA' && (
                              <span
                                className="shrink-0 cursor-help text-xs font-semibold text-rose-700"
                                title={`Concerns: ${d.concerns}`}
                              >
                                !
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 tabular-nums text-stone-900" title={d.age_category}>
                          {d.age ?? '—'}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2">
                          <RoleBadge role={d.role} />
                        </td>
                        <td className="overflow-hidden px-3 py-2">
                          <div className="flex items-baseline gap-2">
                            <span className="truncate text-stone-800" title={d.church_name}>
                              {d.church_name}
                            </span>
                            <span
                              className="shrink-0 text-xs text-stone-500"
                              title={`${d.zone_name} · ${d.circuit_name}`}
                            >
                              {d.zone_name}
                            </span>
                          </div>
                        </td>
                        <td className="overflow-hidden whitespace-nowrap px-3 py-2 text-right">
                          <FeeCell d={d} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-2 text-right">
                          <div className="inline-flex items-center justify-end gap-0.5">
                            <button
                              type="button"
                              onClick={() => handleSingleIdCard(d)}
                              disabled={pdfBusy}
                              title="Download PDF ID card"
                              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100/70 disabled:opacity-50"
                            >
                              <Download className="h-3.5 w-3.5" />
                              {pdfBusy ? '...' : 'ID card'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(d)}
                              title="Edit delegate"
                              aria-label={`Edit ${formatFullName(d)}`}
                              className="rounded-lg p-1.5 text-stone-500 transition hover:bg-stone-100 hover:text-stone-800"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(d)}
                              title="Delete delegate"
                              aria-label={`Delete ${formatFullName(d)}`}
                              className="rounded-lg p-1.5 text-stone-500 transition hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <Pagination
              page={page}
              pageSize={pageSize}
              total={total}
              onPageChange={setPage}
              onPageSizeChange={(sz) => {
                setPageSize(sz);
                setPage(1);
              }}
            />
          </>
        )}
      </div>

      {/* Edit Delegate Modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Edit Delegate"
        description={editing ? `Update registration details for ${formatFullName(editing)}` : ''}
        size="2xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditing(null)}
              disabled={savingEdit}
              className="fi-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="edit-delegate-form"
              disabled={savingEdit}
              className="fi-btn-primary"
            >
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </>
        }
      >
        <form id="edit-delegate-form" onSubmit={handleSaveEdit} className="space-y-4">
          {editError && (
            <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{editError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* Left Form Fields — clean symmetrical 2-column grid */}
            <div className="space-y-4 lg:col-span-7">
              <div className="rounded-xl border border-stone-200/80 bg-stone-50/50 p-4">
                <OrgCascadeSelect
                  layout="stacked"
                  zoneId={editForm.zoneId}
                  circuitId={editForm.circuitId}
                  churchId={editForm.churchId}
                  required
                  onMetaChange={setEditOrgMeta}
                  onChange={(next) =>
                    setEditForm((prev) => ({
                      ...prev,
                      zoneId: next.zoneId,
                      circuitId: next.circuitId,
                      churchId: next.churchId,
                    }))
                  }
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="fi-label">
                    First Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    className="fi-input"
                    value={editForm.first_name}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, first_name: e.target.value }))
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
                    className="fi-input"
                    value={editForm.last_name}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, last_name: e.target.value }))
                    }
                  />
                </div>

                <div>
                  <label className="fi-label">Middle Name</label>
                  <input
                    type="text"
                    className="fi-input"
                    value={editForm.middle_name}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, middle_name: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <label className="fi-label">Suffix</label>
                  <input
                    type="text"
                    placeholder="Jr., III"
                    className="fi-input"
                    value={editForm.suffix}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, suffix: e.target.value }))
                    }
                  />
                </div>

                <div>
                  <label className="fi-label">Nickname (ID Badge)</label>
                  <input
                    type="text"
                    className="fi-input"
                    value={editForm.nickname}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, nickname: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <label className="fi-label">
                    Age
                    {editForm.age && Number(editForm.age) > 0 && (
                      <span className="ml-1.5 font-normal text-stone-500">
                        · {computeAgeCategory(Number(editForm.age))}
                      </span>
                    )}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    className="fi-input"
                    value={editForm.age}
                    onChange={(e) => setEditForm((p) => ({ ...p, age: e.target.value }))}
                  />
                </div>

                <div>
                  <label className="fi-label">Role</label>
                  <CustomSelect
                    value={editForm.role}
                    onChange={(val) =>
                      {
                      const nextRole = val as DelegateRole;
                      const std = String(getStandardFee(editForm.registration_type, nextRole));
                      setEditForm((p) => ({
                        ...p,
                        role: nextRole,
                        amount_paid: isFeeExempt(nextRole) || !editFeeDirty ? std : p.amount_paid,
                      }));
                    }
                    }
                    options={DELEGATE_ROLES.map((r) => ({
                      value: r.value,
                      label: r.label,
                    }))}
                    ariaLabel="Role"
                  />
                </div>
                <div className="col-span-full">
                  <label className="fi-label">Registration category</label>
                  <CategoryPicker
                    compact
                    value={editForm.category}
                    age={editForm.age.trim() ? Number(editForm.age) : null}
                    onChange={(val) =>
                      setEditForm((p) => ({
                        ...p,
                        category: val,
                        is_pk: val === 'pk' ? true : p.category === 'pk' ? false : p.is_pk,
                      }))
                    }
                  />
                </div>

                <div>
                  <label className="fi-label">Registration Type</label>
                  <CustomSelect
                    value={editForm.registration_type}
                    onChange={(val) => {
                      const nextType = val as RegistrationType;
                      const nextStd = getStandardFee(nextType, editForm.role);
                      setEditForm((p) => ({
                        ...p,
                        registration_type: nextType,
                        amount_paid: editFeeDirty ? p.amount_paid : String(nextStd),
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
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label className="whitespace-nowrap text-sm font-medium text-stone-700">
                      Amount Paid (PHP)
                    </label>
                    {Number(editForm.amount_paid || 0) !==
                      getStandardFee(editForm.registration_type, editForm.role) && (
                      <button
                        type="button"
                        onClick={() => {
                          const std = getStandardFee(editForm.registration_type, editForm.role);
                          setEditForm((p) => ({ ...p, amount_paid: String(std) }));
                          setEditFeeDirty(false);
                        }}
                        className="whitespace-nowrap text-xs font-semibold text-amber-700 hover:text-amber-900"
                      >
                        Reset ({formatCurrency(getStandardFee(editForm.registration_type, editForm.role))})
                      </button>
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
                      className="fi-input pl-7 tabular-nums"
                      placeholder={String(getStandardFee(editForm.registration_type, editForm.role))}
                      value={editForm.amount_paid}
                      onChange={(e) => {
                        setEditForm((p) => ({ ...p, amount_paid: e.target.value }));
                        setEditFeeDirty(true);
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label className="fi-label">Fee Note / Remarks</label>
                  <input
                    type="text"
                    placeholder="e.g. Discounted / Hangyo, Waived"
                    className="fi-input"
                    value={editForm.fee_note}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, fee_note: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <label className="fi-label">Medical / Dietary Concerns</label>
                  <input
                    type="text"
                    className="fi-input"
                    placeholder="NA if none"
                    value={editForm.concerns}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, concerns: e.target.value }))
                    }
                  />
                </div>
              </div>

              {canToggleFood && (
                <div className="flex flex-col justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/40 px-4 py-3 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-xs font-semibold text-stone-800">
                      Meal / Food Availment (Registration Table)
                    </p>
                    <p className="text-[11px] text-stone-500">
                      Mark whether food is included in this delegate&apos;s registration.
                    </p>
                  </div>
                  <div className="inline-flex rounded-lg border border-stone-200 bg-white p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setEditForm((p) => ({ ...p, include_food: true }))}
                      className={`rounded-md px-3 py-1 font-semibold transition ${
                        editForm.include_food
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      With Food
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditForm((p) => ({ ...p, include_food: false }))}
                      className={`rounded-md px-3 py-1 font-semibold transition ${
                        !editForm.include_food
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

            {/* Right Live ID Card Preview */}
            <aside className="lg:sticky lg:top-2 lg:col-span-5">
              <LiveIdCardPreview
                firstName={editForm.first_name}
                middleName={editForm.middle_name}
                lastName={editForm.last_name}
                suffix={editForm.suffix}
                nickname={editForm.nickname}
                age={editForm.age}
                role={editForm.role}
                isPk={editForm.is_pk}
                concerns={editForm.concerns}
                zoneName={editOrgMeta.zoneName}
                circuitName={editOrgMeta.circuitName}
                churchName={editOrgMeta.churchName}
                orgReady={Boolean(editForm.zoneId && editForm.circuitId && editForm.churchId)}
              />
            </aside>
          </div>
        </form>
      </Modal>

      {/* Delete Single Confirmation */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmSingleDelete}
        loading={deletingSingle}
        title="Delete Delegate"
        message={
          deleteTarget
            ? `Are you sure you want to permanently remove ${formatFullName(
                deleteTarget
              )}? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
      />

      {/* Bulk Delete Confirmation */}
      <ConfirmModal
        open={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={confirmBulkDelete}
        loading={deletingBulk}
        title="Delete Selected Delegates"
        message={`Are you sure you want to permanently delete ${selectedIds.length} selected delegate(s)? This action cannot be undone.`}
        confirmLabel={`Delete ${selectedIds.length} Delegate(s)`}
      />
    </div>
  );
};
