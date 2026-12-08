import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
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
import { api, ApiError } from '../api/client';
import type {
  Church,
  Circuit,
  Delegate,
  DelegateRole,
  EventSettings,
  RegistrationType,
  Zone,
} from '../types';
import { DELEGATE_ROLES } from '../types';
import { CustomSelect } from '../components/ui/CustomSelect';
import { Pagination } from '../components/ui/Pagination';
import { EmptyState } from '../components/ui/EmptyState';
import { Spinner } from '../components/ui/Spinner';
import { Modal } from '../components/ui/Modal';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { OrgCascadeSelect } from '../components/ui/OrgCascadeSelect';
import { useToast } from '../context/ToastContext';
import {
  computeAgeCategory,
  downloadBlob,
  formatCurrency,
  formatFullName,
  formatRoleLabel,
} from '../utils/format';

export const DelegatesPage: React.FC = () => {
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
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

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
    concerns: '',
    registration_type: 'onsite' as RegistrationType,
    amount_paid: '',
    fee_note: '',
    zoneId: '',
    circuitId: '',
    churchId: '',
  });
  const [editFeeDirty, setEditFeeDirty] = useState(false);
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
  const getStandardFee = (regType: RegistrationType) =>
    regType === 'pre_registration' ? preRegFee : onsiteFee;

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
        page,
        page_size: pageSize,
      });
      setDelegates(res.items);
      setTotal(res.total);
    } catch {
      toast.error('Failed to load delegates');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, zoneId, circuitId, churchId, role, isPk, page, pageSize, toast]);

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
    setPage(1);
    setSearchParams({});
  };

  const hasFilters = Boolean(search || zoneId || circuitId || churchId || role || isPk);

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
    const stdFee = getStandardFee(regType);
    const hasCustomAmount =
      d.amount_paid !== null &&
      d.amount_paid !== undefined &&
      Number(d.amount_paid) !== stdFee;
    setEditFeeDirty(hasCustomAmount);
    setEditForm({
      first_name: d.first_name,
      last_name: d.last_name,
      middle_name: d.middle_name || '',
      suffix: d.suffix || '',
      nickname: d.nickname || '',
      age: String(d.age),
      role: d.role,
      is_pk: d.is_pk,
      concerns: d.concerns || '',
      registration_type: regType,
      amount_paid:
        d.amount_paid !== null && d.amount_paid !== undefined
          ? String(d.amount_paid)
          : String(stdFee),
      fee_note: d.fee_note || '',
      zoneId: String(d.zone_id),
      circuitId: String(d.circuit_id),
      churchId: String(d.church_id),
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setEditError(null);

    const trimmedAmount = editForm.amount_paid.trim();
    if (
      trimmedAmount !== '' &&
      (Number.isNaN(Number(trimmedAmount)) || Number(trimmedAmount) < 0)
    ) {
      setEditError('Please enter a valid non-negative Amount Paid.');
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
        age: Number(editForm.age),
        role: editForm.role,
        is_pk: editForm.is_pk,
        concerns: editForm.concerns.trim() || 'NA',
        registration_type: editForm.registration_type,
        amount_paid: trimmedAmount !== '' ? Number(trimmedAmount) : null,
        fee_note: editForm.fee_note.trim() || null,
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
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-wide text-amber-950 sm:text-3xl">Delegates</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage registered NEMD delegates, generate A7 PDF ID cards, and export records.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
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

      {/* Filters Card */}
      <div className="fi-card p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative sm:col-span-2 lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, nickname, church..."
              className="fi-input pl-9"
            />
          </div>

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

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Pastor&apos;s Kid:</span>
            {[
              { value: '', label: 'All' },
              { value: 'true', label: 'PK Only' },
              { value: 'false', label: 'Non-PK' },
            ].map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => {
                  setIsPk(opt.value);
                  setPage(1);
                }}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                  isPk === opt.value
                    ? 'bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-600/20'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 hover:text-amber-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Filters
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

      {/* Table Card */}
      <div className="fi-card overflow-hidden">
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
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-stone-200/80 text-left text-sm">
                <thead className="bg-stone-50/70 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                  <tr>
                    <th className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAll}
                        className="h-4 w-4 rounded border-stone-300 text-amber-600 focus:ring-amber-500"
                        aria-label="Select all delegates on page"
                      />
                    </th>
                    <th className="px-4 py-3">Delegate</th>
                    <th className="px-4 py-3">Age</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3 text-center">PK</th>
                    <th className="px-4 py-3">Church &amp; District</th>
                    <th className="px-4 py-3 text-right">Fee</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 bg-white">
                  {delegates.map((d) => {
                    const checked = selectedIds.includes(d.id);
                    const pdfBusy = downloadingIds.includes(d.id);
                    return (
                      <tr
                        key={d.id}
                        className={`transition hover:bg-amber-50/30 ${
                          checked ? 'bg-amber-50/50' : ''
                        }`}
                      >
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelectOne(d.id)}
                            className="h-4 w-4 rounded border-stone-300 text-amber-600 focus:ring-amber-500"
                            aria-label={`Select ${formatFullName(d)}`}
                          />
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-stone-900">
                            {formatFullName(d)}
                          </div>
                          {(d.nickname || (d.concerns && d.concerns !== 'NA')) && (
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-stone-500">
                              {d.nickname && <span>&ldquo;{d.nickname}&rdquo;</span>}
                              {d.concerns && d.concerns !== 'NA' && (
                                <span
                                  className="max-w-[240px] truncate text-stone-400"
                                  title={d.concerns}
                                >
                                  {d.nickname ? '· ' : ''}
                                  {d.concerns}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span className="font-medium tabular-nums text-stone-900">
                            {d.age}
                          </span>
                          <span className="ml-2 text-xs text-stone-400">
                            {d.age_category}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-stone-700">
                          {formatRoleLabel(d.role)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-center">
                          {d.is_pk ? (
                            <span className="text-xs font-semibold text-amber-700">
                              Yes
                            </span>
                          ) : (
                            <span className="text-stone-300">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-stone-800">
                            {d.church_name}
                          </div>
                          <div className="mt-0.5 text-xs text-stone-500">
                            <span className="font-medium text-stone-600">
                              {d.zone_name}
                            </span>
                            <span className="mx-1.5 text-stone-300">·</span>
                            <span>{d.circuit_name}</span>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="font-medium tabular-nums text-stone-800">
                            {formatCurrency(d.amount_paid)}
                          </div>
                          <div className="mt-0.5 text-[11px] text-stone-400">
                            {d.registration_type === 'pre_registration' ? 'Pre-Reg' : 'On-Site'}
                          </div>
                          {d.fee_note && (
                            <div
                              className="mt-0.5 ml-auto max-w-[160px] truncate text-[11px] font-medium text-amber-800"
                              title={d.fee_note}
                            >
                              {d.fee_note}
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => handleSingleIdCard(d)}
                              disabled={pdfBusy}
                              title="Download PDF ID Card"
                              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 transition hover:border-amber-300 hover:bg-amber-50/70 hover:text-amber-900 disabled:opacity-50"
                            >
                              <Download className="h-3.5 w-3.5 text-stone-400" />
                              {pdfBusy ? '...' : 'ID'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(d)}
                              title="Edit delegate"
                              className="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(d)}
                              title="Delete delegate"
                              className="rounded-lg p-1.5 text-stone-400 transition hover:bg-rose-50 hover:text-rose-600"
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
        size="lg"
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
        <form id="edit-delegate-form" onSubmit={handleSaveEdit} className="space-y-5">
          {editError && (
            <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{editError}</span>
            </div>
          )}

          <OrgCascadeSelect
            zoneId={editForm.zoneId}
            circuitId={editForm.circuitId}
            churchId={editForm.churchId}
            required
            onChange={(next) =>
              setEditForm((prev) => ({
                ...prev,
                zoneId: next.zoneId,
                circuitId: next.circuitId,
                churchId: next.churchId,
              }))
            }
          />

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
            <div className="grid grid-cols-2 gap-3">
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
                <label className="fi-label">Nickname</label>
                <input
                  type="text"
                  className="fi-input"
                  value={editForm.nickname}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, nickname: e.target.value }))
                  }
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="fi-label">
                Age <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min={1}
                max={120}
                required
                className="fi-input"
                value={editForm.age}
                onChange={(e) => setEditForm((p) => ({ ...p, age: e.target.value }))}
              />
              {editForm.age && Number(editForm.age) > 0 && (
                <p className="mt-1 text-xs font-medium text-stone-500">
                  Category: {computeAgeCategory(Number(editForm.age))}
                </p>
              )}
            </div>

            <div>
              <label className="fi-label">Role</label>
              <CustomSelect
                value={editForm.role}
                onChange={(val) =>
                  setEditForm((p) => ({ ...p, role: val as DelegateRole }))
                }
                options={DELEGATE_ROLES.map((r) => ({
                  value: r.value,
                  label: r.label,
                }))}
                ariaLabel="Role"
              />
            </div>

            <div className="flex items-end pb-2">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={editForm.is_pk}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, is_pk: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                />
                Pastor&apos;s Kid (PK)
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="fi-label">Registration Type</label>
              <CustomSelect
                value={editForm.registration_type}
                onChange={(val) => {
                  const nextType = val as RegistrationType;
                  const nextStd = getStandardFee(nextType);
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
                <label className="text-sm font-medium text-slate-700">
                  Amount Paid (PHP)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const std = getStandardFee(editForm.registration_type);
                    setEditForm((p) => ({ ...p, amount_paid: String(std) }));
                    setEditFeeDirty(false);
                  }}
                  className="text-[11px] font-semibold text-amber-700 hover:text-amber-900"
                >
                  Use Standard ({formatCurrency(getStandardFee(editForm.registration_type))})
                </button>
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
                  placeholder={String(getStandardFee(editForm.registration_type))}
                  value={editForm.amount_paid}
                  onChange={(e) => {
                    setEditForm((p) => ({ ...p, amount_paid: e.target.value }));
                    setEditFeeDirty(true);
                  }}
                />
              </div>
              <p className="mt-1 text-[11px] text-stone-500">
                Standard {editForm.registration_type === 'pre_registration' ? 'Pre-Reg' : 'On-Site'} rate:{' '}
                {formatCurrency(getStandardFee(editForm.registration_type))}
              </p>
            </div>
          </div>

          <div>
            <label className="fi-label">Fee Note / Remarks (e.g. Discounted / Hangyo)</label>
            <input
              type="text"
              placeholder="Optional: Discounted / Hangyo, Scholar, Waived..."
              className="fi-input"
              value={editForm.fee_note}
              onChange={(e) =>
                setEditForm((p) => ({ ...p, fee_note: e.target.value }))
              }
            />
          </div>

          <div>
            <label className="fi-label">Medical / Dietary Concerns</label>
            <textarea
              rows={2}
              className="fi-input"
              placeholder="NA if none"
              value={editForm.concerns}
              onChange={(e) =>
                setEditForm((p) => ({ ...p, concerns: e.target.value }))
              }
            />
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
