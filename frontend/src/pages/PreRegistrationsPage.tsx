import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Image as ImageIcon,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { api, ApiError, resolveAssetUrl } from '../api/client';
import type {
  Church,
  Circuit,
  CsvImportResult,
  DelegateRole,
  PreRegistration,
  PreRegistrationStatus,
  Zone,
} from '../types';
import { DELEGATE_ROLES, PRE_REG_STATUSES } from '../types';
import {
  AgeCategoryBadge,
  PkBadge,
  RoleBadge,
  StatusBadge,
  ZonePill,
} from '../components/ui/Badges';
import { Pagination } from '../components/ui/Pagination';
import { EmptyState } from '../components/ui/EmptyState';
import { Spinner } from '../components/ui/Spinner';
import { Modal } from '../components/ui/Modal';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { OrgCascadeSelect } from '../components/ui/OrgCascadeSelect';
import { CustomSelect } from '../components/ui/CustomSelect';
import { CategoryPicker } from '../components/ui/CategoryPicker';
import { categoryAgeError, categoryInfo, categoryShort, type DelegateCategory } from '../utils/categories';
import { useToast } from '../context/ToastContext';
import {
  computeAgeCategory,
  downloadBlob,
  formatCurrency,
  formatDate,
  formatFullName,
} from '../utils/format';

interface PreRegFormState {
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
  contact_number: string;
  amount_paid: string;
  reference_number: string;
  status: PreRegistrationStatus;
  zoneId: string;
  circuitId: string;
  churchId: string;
}

const EMPTY_FORM: PreRegFormState = {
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
  contact_number: '',
  amount_paid: '',
  reference_number: '',
  status: 'pending',
  zoneId: '',
  circuitId: '',
  churchId: '',
};

export const PreRegistrationsPage: React.FC = () => {
  const toast = useToast();

  // Filters
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [status, setStatus] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [circuitId, setCircuitId] = useState('');
  const [churchId, setChurchId] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Dropdown options
  const [zones, setZones] = useState<Zone[]>([]);
  const [circuits, setCircuits] = useState<Circuit[]>([]);
  const [churches, setChurches] = useState<Church[]>([]);

  // Data
  const [items, setItems] = useState<PreRegistration[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  // Lightbox
  const [proofPreview, setProofPreview] = useState<PreRegistration | null>(null);

  // Create / Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PreRegistration | null>(null);
  const [form, setForm] = useState<PreRegFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);

  // Approve Modal
  const [approveTarget, setApproveTarget] = useState<PreRegistration | null>(null);
  const [approving, setApproving] = useState(false);

  // Delete Modal
  const [deleteTarget, setDeleteTarget] = useState<PreRegistration | null>(null);
  const [deleting, setDeleting] = useState(false);

  // CSV Import Modal
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [importingCsv, setImportingCsv] = useState(false);
  const [csvResult, setCsvResult] = useState<CsvImportResult | null>(null);
  const [downloadingTpl, setDownloadingTpl] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [search]);

  useEffect(() => {
    api.zones
      .list()
      .then(setZones)
      .catch(() => {});
  }, []);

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

  const fetchItems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.preRegistrations.list({
        search: debouncedSearch || undefined,
        status: status || undefined,
        zone_id: zoneId || undefined,
        circuit_id: circuitId || undefined,
        church_id: churchId || undefined,
        page,
        page_size: pageSize,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch {
      toast.error('Failed to load pre-registrations');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, status, zoneId, circuitId, churchId, page, pageSize, toast]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const hasFilters = Boolean(search || status || zoneId || circuitId || churchId);

  const resetFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setStatus('');
    setZoneId('');
    setCircuitId('');
    setChurchId('');
    setPage(1);
  };

  // Create / Edit handlers
  const openCreateModal = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (pr: PreRegistration) => {
    setEditing(pr);
    setFormError(null);
    setForm({
      first_name: pr.first_name,
      last_name: pr.last_name,
      middle_name: pr.middle_name || '',
      suffix: pr.suffix || '',
      nickname: pr.nickname || '',
      age: pr.age === null ? '' : String(pr.age),
      role: pr.role,
      is_pk: pr.is_pk,
      category: pr.category ?? '',
      concerns: pr.concerns || '',
      contact_number: pr.contact_number || '',
      amount_paid: pr.amount_paid !== null && pr.amount_paid !== undefined ? String(pr.amount_paid) : '',
      reference_number: pr.reference_number || '',
      status: pr.status,
      zoneId: String(pr.zone_id),
      circuitId: String(pr.circuit_id),
      churchId: String(pr.church_id),
    });
    setFormOpen(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.zoneId || !form.circuitId || !form.churchId) {
      setFormError('Please select a Zone, Circuit, and Church.');
      return;
    }

    const categoryProblem = categoryAgeError(form.category, form.age.trim() ? Number(form.age) : null);
    if (categoryProblem) {
      setFormError(categoryProblem);
      return;
    }

    setSavingForm(true);
    const payload = {
      first_name: form.first_name.trim(),
      last_name: form.last_name.trim(),
      middle_name: form.middle_name.trim() || null,
      suffix: form.suffix.trim(),
      nickname: form.nickname.trim() || null,
      age: form.age.trim() ? Number(form.age) : null,
      role: form.role,
      is_pk: form.is_pk,
      category: (form.category || null) as DelegateCategory | null,
      concerns: form.concerns.trim() || 'NA',
      contact_number: form.contact_number.trim() || null,
      amount_paid: form.amount_paid !== '' ? Number(form.amount_paid) : null,
      reference_number: form.reference_number.trim() || null,
      status: form.status,
      zone_id: Number(form.zoneId),
      circuit_id: Number(form.circuitId),
      church_id: Number(form.churchId),
    };

    try {
      if (editing) {
        await api.preRegistrations.update(editing.id, payload);
        toast.success('Pre-registration updated');
      } else {
        await api.preRegistrations.create(payload);
        toast.success('Pre-registration added');
      }
      setFormOpen(false);
      fetchItems();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to save pre-registration.';
      setFormError(msg);
    } finally {
      setSavingForm(false);
    }
  };

  // Approve handler
  const handleConfirmApprove = async () => {
    if (!approveTarget) return;
    setApproving(true);
    try {
      const res = await api.preRegistrations.approve(approveTarget.id);
      toast.success(
        'Approved & Converted!',
        `${formatFullName(res.delegate)} is now an official registered delegate.`
      );
      setApproveTarget(null);
      fetchItems();
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Unable to approve this pre-registration.';
      toast.error('Approval Failed', msg);
      setApproveTarget(null);
    } finally {
      setApproving(false);
    }
  };

  // Delete handler
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.preRegistrations.delete(deleteTarget.id);
      toast.success('Pre-registration deleted');
      setDeleteTarget(null);
      fetchItems();
    } catch {
      toast.error('Failed to delete pre-registration');
    } finally {
      setDeleting(false);
    }
  };

  // CSV handlers
  const handleDownloadTemplate = async () => {
    setDownloadingTpl(true);
    try {
      const blob = await api.preRegistrations.downloadCsvTemplate();
      downloadBlob(blob, 'pre_registrations_template.csv');
      toast.success('CSV Template downloaded');
    } catch {
      toast.error('Failed to download CSV template');
    } finally {
      setDownloadingTpl(false);
    }
  };

  const handleImportCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvFile) return;
    setImportingCsv(true);
    setCsvResult(null);
    try {
      const result = await api.preRegistrations.importCsv(csvFile);
      setCsvResult(result);
      toast.success(
        'CSV Import Completed',
        `Imported: ${result.imported}, Skipped: ${result.skipped}, Failed: ${result.failed}`
      );
      fetchItems();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'CSV import failed.';
      toast.error('Import Error', msg);
    } finally {
      setImportingCsv(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-wide text-amber-950 sm:text-3xl">
            Pre-Registrations
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Verify GCash payment proofs, import CSV batches, and approve submissions into official delegates.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/pre-registration"
            target="_blank"
            rel="noreferrer"
            className="fi-btn-secondary"
          >
            <ExternalLink className="h-4 w-4 text-amber-600" />
            Public Form
          </Link>
          <button
            type="button"
            onClick={() => {
              setCsvFile(null);
              setCsvResult(null);
              setCsvOpen(true);
            }}
            className="fi-btn-secondary"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            Import CSV
          </button>
          <button type="button" onClick={openCreateModal} className="fi-btn-primary">
            <Plus className="h-4 w-4" />
            New Pre-Registration
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="fi-card p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, contact, reference #..."
              className="fi-input pl-9"
            />
          </div>

          <CustomSelect
            value={status}
            onChange={(val) => {
              setStatus(val);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All Statuses' },
              ...PRE_REG_STATUSES.map((st) => ({
                value: st.value,
                label: st.label,
              })),
            ]}
            ariaLabel="Filter by Status"
          />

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
            menuMinWidth={240}
            options={[
              { value: '', label: 'All Circuits' },
              ...circuits.map((c) => ({
                value: String(c.id),
                label: c.circuit_name,
              })),
            ]}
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
        </div>

        {hasFilters && (
          <div className="mt-3 flex justify-end border-t border-slate-100 pt-2.5">
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 hover:text-amber-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="fi-card overflow-hidden">
        {loading ? (
          <Spinner label="Loading pre-registrations..." />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<ClipboardCheck className="h-6 w-6" />}
            title="No pre-registrations found"
            description={
              hasFilters
                ? 'No submissions match your active filters.'
                : 'Share the public pre-registration link or import a CSV to get started.'
            }
            action={
              hasFilters ? (
                <button type="button" onClick={resetFilters} className="fi-btn-secondary">
                  Reset Filters
                </button>
              ) : (
                <button type="button" onClick={openCreateModal} className="fi-btn-primary">
                  <Plus className="h-4 w-4" />
                  Add Pre-Registration
                </button>
              )
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200/80 text-left text-sm">
                <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3.5">Registrant</th>
                    <th className="px-4 py-3.5">Details</th>
                    <th className="px-4 py-3.5">Church &amp; Zone</th>
                    <th className="px-4 py-3.5">Payment &amp; Proof</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {items.map((pr) => (
                    <tr key={pr.id} className="transition hover:bg-slate-50/70">
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-slate-900">
                          {formatFullName(pr)}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {pr.contact_number || 'No contact #'}
                          <span className="mx-1.5 text-slate-300">•</span>
                          <span>{formatDate(pr.submission_date)}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-slate-700">
                            {pr.age === null ? 'Age not set' : `${pr.age} yrs`}
                          </span>
                          {pr.age !== null && <AgeCategoryBadge category={pr.age_category} />}
                        </div>
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <RoleBadge role={pr.role} />
                          {pr.category ? (
                            <span
                              className="rounded bg-amber-100 px-1.5 text-[11px] font-bold text-amber-900"
                              title={categoryInfo(pr.category)?.label}
                            >
                              {categoryShort(pr.category)}
                            </span>
                          ) : (
                            <PkBadge isPk={pr.is_pk} />
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-slate-800">{pr.church_name}</div>
                        <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                          <ZonePill zoneName={pr.zone_name} />
                          <span>•</span>
                          <span>{pr.circuit_name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          {pr.proof_of_payment_url ? (
                            <button
                              type="button"
                              onClick={() => setProofPreview(pr)}
                              className="group relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 shadow-sm transition hover:ring-2 hover:ring-amber-500"
                              title="Click to inspect GCash screenshot"
                            >
                              <img
                                src={resolveAssetUrl(pr.proof_of_payment_url) || ''}
                                alt="GCash Proof"
                                className="h-full w-full object-cover transition group-hover:scale-105"
                              />
                            </button>
                          ) : (
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-slate-300">
                              <ImageIcon className="h-4 w-4" />
                            </div>
                          )}
                          <div className="min-w-0 text-xs">
                            <div className="font-semibold text-slate-800">
                              {formatCurrency(pr.amount_paid)}
                            </div>
                            <div className="truncate font-mono text-[11px] text-slate-500">
                              {pr.reference_number || 'No Ref #'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={pr.status} />
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          {pr.status !== 'approved' && (
                            <button
                              type="button"
                              onClick={() => setApproveTarget(pr)}
                              title="Approve & Convert to Delegate"
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(pr)}
                            title="Edit pre-registration"
                            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-amber-600"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(pr)}
                            title="Delete pre-registration"
                            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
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

      {/* GCash Proof Lightbox Modal */}
      <Modal
        open={Boolean(proofPreview)}
        onClose={() => setProofPreview(null)}
        title="Proof of Payment"
        description={
          proofPreview
            ? `${formatFullName(proofPreview)} • ${formatCurrency(
                proofPreview.amount_paid
              )} • Ref: ${proofPreview.reference_number || 'N/A'}`
            : ''
        }
        size="lg"
        footer={
          <>
            {proofPreview?.proof_of_payment_url && (
              <a
                href={resolveAssetUrl(proofPreview.proof_of_payment_url) || '#'}
                target="_blank"
                rel="noreferrer"
                className="fi-btn-secondary"
              >
                <ExternalLink className="h-4 w-4" />
                Open Full Size
              </a>
            )}
            {proofPreview && proofPreview.status !== 'approved' && (
              <button
                type="button"
                onClick={() => {
                  const target = proofPreview;
                  setProofPreview(null);
                  setApproveTarget(target);
                }}
                className="fi-btn-success"
              >
                <CheckCircle2 className="h-4 w-4" />
                Approve &amp; Convert
              </button>
            )}
          </>
        }
      >
        {proofPreview?.proof_of_payment_url && (
          <div className="flex flex-col items-center justify-center rounded-xl bg-slate-900/5 p-3">
            <img
              src={resolveAssetUrl(proofPreview.proof_of_payment_url) || ''}
              alt="GCash Payment Proof"
              className="max-h-[60vh] rounded-lg object-contain shadow-md"
            />
          </div>
        )}
      </Modal>

      {/* Create / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Pre-Registration' : 'New Pre-Registration'}
        description={
          editing
            ? `Update details for ${formatFullName(editing)}`
            : 'Manually record a delegate pre-registration.'
        }
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              disabled={savingForm}
              className="fi-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="prereg-form"
              disabled={savingForm}
              className="fi-btn-primary"
            >
              {savingForm ? 'Saving...' : editing ? 'Save Changes' : 'Create Pre-Registration'}
            </button>
          </>
        }
      >
        <form id="prereg-form" onSubmit={handleFormSubmit} className="space-y-5">
          {formError && (
            <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <OrgCascadeSelect
            zoneId={form.zoneId}
            circuitId={form.circuitId}
            churchId={form.churchId}
            required
            onChange={(next) =>
              setForm((prev) => ({
                ...prev,
                zoneId: next.zoneId,
                circuitId: next.circuitId,
                churchId: next.churchId,
              }))
            }
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="fi-label">
                First Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                className="fi-input"
                value={form.first_name}
                onChange={(e) => setForm((p) => ({ ...p, first_name: e.target.value }))}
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
                value={form.last_name}
                onChange={(e) => setForm((p) => ({ ...p, last_name: e.target.value }))}
              />
            </div>
            <div>
              <label className="fi-label">Middle Name</label>
              <input
                type="text"
                className="fi-input"
                value={form.middle_name}
                onChange={(e) => setForm((p) => ({ ...p, middle_name: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="fi-label">Suffix</label>
                <input
                  type="text"
                  className="fi-input"
                  value={form.suffix}
                  onChange={(e) => setForm((p) => ({ ...p, suffix: e.target.value }))}
                />
              </div>
              <div>
                <label className="fi-label">Nickname</label>
                <input
                  type="text"
                  className="fi-input"
                  value={form.nickname}
                  onChange={(e) => setForm((p) => ({ ...p, nickname: e.target.value }))}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label className="fi-label">
                Age
              </label>
              <input
                type="number"
                min={1}
                max={120}
                className="fi-input"
                value={form.age}
                onChange={(e) => setForm((p) => ({ ...p, age: e.target.value }))}
              />
              {form.age && Number(form.age) > 0 && (
                <div className="mt-1">
                  <AgeCategoryBadge category={computeAgeCategory(Number(form.age))} />
                </div>
              )}
            </div>
            <div>
              <label className="fi-label">Role</label>
              <CustomSelect
                value={form.role}
                onChange={(val) =>
                  setForm((p) => ({ ...p, role: val as DelegateRole }))
                }
                options={DELEGATE_ROLES.map((r) => ({
                  value: r.value,
                  label: r.label,
                }))}
                ariaLabel="Role"
              />
            </div>
            <div>
              <label className="fi-label">Status</label>
              <CustomSelect
                value={form.status}
                onChange={(val) =>
                  setForm((p) => ({
                    ...p,
                    status: val as PreRegistrationStatus,
                  }))
                }
                options={PRE_REG_STATUSES.map((s) => ({
                  value: s.value,
                  label: s.label,
                }))}
                ariaLabel="Status"
              />
            </div>
            <div className="col-span-full">
              <label className="fi-label">Registration category</label>
              <CategoryPicker
                compact
                value={form.category}
                age={form.age.trim() ? Number(form.age) : null}
                onChange={(val) =>
                  setForm((p) => ({
                    ...p,
                    category: val,
                    is_pk: val === 'pk' ? true : p.category === 'pk' ? false : p.is_pk,
                  }))
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="fi-label">Contact Number</label>
              <input
                type="text"
                placeholder="09171234567"
                className="fi-input"
                value={form.contact_number}
                onChange={(e) =>
                  setForm((p) => ({ ...p, contact_number: e.target.value }))
                }
              />
            </div>
            <div>
              <label className="fi-label">Amount Paid (PHP)</label>
              <input
                type="number"
                step="0.01"
                min={0}
                placeholder="720.00"
                className="fi-input"
                value={form.amount_paid}
                onChange={(e) => setForm((p) => ({ ...p, amount_paid: e.target.value }))}
              />
            </div>
            <div>
              <label className="fi-label">GCash Reference #</label>
              <input
                type="text"
                placeholder="GCASH12345"
                className="fi-input"
                value={form.reference_number}
                onChange={(e) =>
                  setForm((p) => ({ ...p, reference_number: e.target.value }))
                }
              />
            </div>
          </div>

          <div>
            <label className="fi-label">Medical / Dietary Concerns</label>
            <input
              type="text"
              placeholder="NA if none"
              className="fi-input"
              value={form.concerns}
              onChange={(e) => setForm((p) => ({ ...p, concerns: e.target.value }))}
            />
          </div>
        </form>
      </Modal>

      {/* Approve Confirmation */}
      <ConfirmModal
        open={Boolean(approveTarget)}
        onClose={() => setApproveTarget(null)}
        onConfirm={handleConfirmApprove}
        loading={approving}
        variant="success"
        title="Approve & Convert to Delegate"
        message={
          approveTarget
            ? `Approve ${formatFullName(approveTarget)} (${approveTarget.church_name}) and convert them into an official registered delegate?`
            : ''
        }
        confirmLabel="Approve & Convert"
      />

      {/* Delete Confirmation */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        title="Delete Pre-Registration"
        message={
          deleteTarget
            ? `Delete pre-registration record for ${formatFullName(deleteTarget)}?`
            : ''
        }
        confirmLabel="Delete"
      />

      {/* CSV Import Modal */}
      <Modal
        open={csvOpen}
        onClose={() => setCsvOpen(false)}
        title="Import Pre-Registrations (CSV)"
        description="Upload a CSV spreadsheet matching the official ZoneID column template."
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCsvOpen(false)}
              className="fi-btn-secondary"
            >
              Close
            </button>
            <button
              type="submit"
              form="csv-import-form"
              disabled={!csvFile || importingCsv}
              className="fi-btn-primary"
            >
              <Upload className="h-4 w-4" />
              {importingCsv ? 'Importing...' : 'Upload & Import'}
            </button>
          </>
        }
      >
        <form id="csv-import-form" onSubmit={handleImportCsv} className="space-y-5">
          <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-amber-200/80 bg-amber-50/70 p-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-semibold text-amber-950">
                Need the CSV format?
              </p>
              <p className="text-xs text-amber-800">
                Download our sample CSV template with all required columns.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              disabled={downloadingTpl}
              className="fi-btn-secondary shrink-0 border-amber-300 py-1.5 text-xs text-amber-900"
            >
              <Download className="h-3.5 w-3.5" />
              {downloadingTpl ? 'Downloading...' : 'Download CSV Template'}
            </button>
          </div>

          <div>
            <label className="fi-label">CSV File</label>
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-6 py-8 text-center transition hover:border-amber-400 hover:bg-amber-50/30">
              <FileSpreadsheet className="mb-2 h-8 w-8 text-amber-600" />
              <span className="text-sm font-semibold text-slate-700">
                {csvFile ? csvFile.name : 'Click to choose a .csv file'}
              </span>
              <span className="mt-1 text-xs text-slate-500">
                {csvFile
                  ? `${(csvFile.size / 1024).toFixed(1)} KB`
                  : 'UTF-8 CSV file with headers'}
              </span>
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  setCsvFile(file);
                  setCsvResult(null);
                }}
              />
            </label>
          </div>

          {csvResult && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <h4 className="text-sm font-bold text-slate-900">Import Summary</h4>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg bg-emerald-50 p-3 text-center ring-1 ring-emerald-200">
                  <p className="text-2xl font-extrabold text-emerald-700">
                    {csvResult.imported}
                  </p>
                  <p className="text-xs font-medium text-emerald-800">Imported</p>
                </div>
                <div className="rounded-lg bg-amber-50 p-3 text-center ring-1 ring-amber-200">
                  <p className="text-2xl font-extrabold text-amber-700">
                    {csvResult.skipped}
                  </p>
                  <p className="text-xs font-medium text-amber-800">Skipped</p>
                </div>
                <div className="rounded-lg bg-rose-50 p-3 text-center ring-1 ring-rose-200">
                  <p className="text-2xl font-extrabold text-rose-700">
                    {csvResult.failed}
                  </p>
                  <p className="text-xs font-medium text-rose-800">Failed</p>
                </div>
              </div>

              {csvResult.errors.length > 0 && (
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-rose-700">
                    Row Warnings / Errors ({csvResult.errors.length})
                  </p>
                  <ul className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-rose-200 bg-white p-2.5 text-xs text-rose-700">
                    {csvResult.errors.map((err, i) => (
                      <li key={i} className="leading-relaxed">
                        • {err}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </form>
      </Modal>
    </div>
  );
};
