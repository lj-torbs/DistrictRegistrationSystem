import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Banknote,
  Building2,
  Check,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { Church, Circuit, EventSettings, Zone } from '../types';
import { CustomSelect } from '../components/ui/CustomSelect';
import { EmptyState } from '../components/ui/EmptyState';
import { Spinner } from '../components/ui/Spinner';
import { Modal } from '../components/ui/Modal';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { useToast } from '../context/ToastContext';
import { formatCurrency, formatDate } from '../utils/format';

export const ChurchesPage: React.FC = () => {
  const toast = useToast();
  const [zones, setZones] = useState<Zone[]>([]);
  const [filterCircuits, setFilterCircuits] = useState<Circuit[]>([]);
  const [allCircuits, setAllCircuits] = useState<Circuit[]>([]);
  const [churches, setChurches] = useState<Church[]>([]);
  const [settings, setSettings] = useState<EventSettings | null>(null);

  const [zoneFilter, setZoneFilter] = useState('');
  const [circuitFilter, setCircuitFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'paid' | 'unpaid'>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [togglingIds, setTogglingIds] = useState<number[]>([]);

  // Add/Edit church modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Church | null>(null);
  const [churchName, setChurchName] = useState('');
  const [modalZoneId, setModalZoneId] = useState('');
  const [modalCircuitId, setModalCircuitId] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Edit contribution payment details modal
  const [contribTarget, setContribTarget] = useState<Church | null>(null);
  const [contribPaid, setContribPaid] = useState(true);
  const [contribAmount, setContribAmount] = useState('');
  const [contribReceiptNumber, setContribReceiptNumber] = useState('');
  const [contribNotes, setContribNotes] = useState('');
  const [contribError, setContribError] = useState<string | null>(null);
  const [savingContrib, setSavingContrib] = useState(false);
  const contribAmountInputRef = useRef<HTMLInputElement>(null);

  const [deleteTarget, setDeleteTarget] = useState<Church | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(t);
  }, [search]);

  useEffect(() => {
    api.zones.list().then(setZones).catch(() => {});
    api.circuits.list().then(setAllCircuits).catch(() => {});
    api.settings.get().then(setSettings).catch(() => {});
  }, []);

  useEffect(() => {
    api.circuits
      .list(zoneFilter ? { zone_id: zoneFilter } : undefined)
      .then(setFilterCircuits)
      .catch(() => setFilterCircuits([]));
  }, [zoneFilter]);

  const fetchChurches = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.churches.list({
        zone_id: zoneFilter || undefined,
        circuit_id: circuitFilter || undefined,
        search: debouncedSearch || undefined,
      });
      setChurches(data);
    } catch {
      toast.error('Failed to load churches');
    } finally {
      setLoading(false);
    }
  }, [zoneFilter, circuitFilter, debouncedSearch, toast]);

  useEffect(() => {
    fetchChurches();
  }, [fetchChurches]);

  // Checklist summary computed over current zone/circuit/search scope
  const checklistStats = useMemo(() => {
    const total = churches.length;
    const paid = churches.filter((c) => c.contribution_paid).length;
    const collected = churches.reduce(
      (sum, c) => sum + (c.contribution_paid && c.contribution_amount ? c.contribution_amount : 0),
      0
    );
    const pct = total > 0 ? Math.round((paid / total) * 100) : 0;
    return { total, paid, unpaid: total - paid, collected, pct };
  }, [churches]);

  const visibleChurches = useMemo(() => {
    if (paymentFilter === 'paid') return churches.filter((c) => c.contribution_paid);
    if (paymentFilter === 'unpaid') return churches.filter((c) => !c.contribution_paid);
    return churches;
  }, [churches, paymentFilter]);

  // 143 churches in one list is ~9,000px of scrolling: page it.
  const PAGE_SIZE = 25;
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(visibleChurches.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pagedChurches = visibleChurches.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  useEffect(() => {
    setPage(1);
  }, [zoneFilter, circuitFilter, debouncedSearch, paymentFilter]);

  const modalCircuits = modalZoneId
    ? allCircuits.filter((c) => String(c.zone_id) === modalZoneId)
    : allCircuits;

  const handleQuickToggleContribution = async (ch: Church) => {
    // Unpaid churches must go through the contribution modal so a receipt number is recorded
    if (!ch.contribution_paid) {
      openContribModal(ch);
      return;
    }

    setTogglingIds((prev) => [...prev, ch.id]);
    try {
      const updated = await api.churches.updateContribution(ch.id, {
        contribution_paid: false,
        contribution_amount: null,
        receipt_number: null,
      });
      setChurches((prev) => prev.map((item) => (item.id === ch.id ? updated : item)));
      toast.success('Marked as Unpaid', ch.church_name);
    } catch (err) {
      toast.error(
        'Failed to update status',
        err instanceof ApiError ? err.message : 'Please try again.'
      );
    } finally {
      setTogglingIds((prev) => prev.filter((id) => id !== ch.id));
    }
  };

  const openContribModal = (ch: Church) => {
    setContribTarget(ch);
    setContribPaid(true);
    const initialAmt =
      ch.contribution_amount !== null
        ? String(ch.contribution_amount)
        : settings && settings.church_contribution_fee > 0
          ? String(settings.church_contribution_fee)
          : '';
    setContribAmount(initialAmt);
    setContribReceiptNumber(ch.contribution_receipt_number || '');
    setContribNotes(ch.contribution_notes || '');
    setContribError(null);
  };

  const handleSaveContrib = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contribTarget) return;
    setContribError(null);

    if (contribPaid && !contribReceiptNumber.trim()) {
      setContribError('Receipt number is required when marking a church contribution as Paid.');
      return;
    }

    setSavingContrib(true);
    try {
      const parsedAmount =
        contribAmount.trim() !== '' ? Number(contribAmount) : null;
      const updated = await api.churches.updateContribution(contribTarget.id, {
        contribution_paid: contribPaid,
        contribution_amount: contribPaid ? parsedAmount : null,
        receipt_number: contribPaid ? contribReceiptNumber.trim() : null,
        contribution_notes: contribNotes.trim() || null,
      });
      setChurches((prev) =>
        prev.map((item) => (item.id === contribTarget.id ? updated : item))
      );
      toast.success('Contribution updated', contribTarget.church_name);
      setContribTarget(null);
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Please try again.';
      setContribError(msg);
      toast.error('Failed to save contribution', msg);
    } finally {
      setSavingContrib(false);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setChurchName('');
    setModalZoneId(zoneFilter || '');
    setModalCircuitId(circuitFilter || '');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (ch: Church) => {
    setEditing(ch);
    setChurchName(ch.church_name);
    setModalZoneId(String(ch.zone_id));
    setModalCircuitId(String(ch.circuit_id));
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!modalCircuitId) {
      setFormError('Please select a circuit.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        church_name: churchName.trim(),
        circuit_id: Number(modalCircuitId),
      };
      if (editing) {
        await api.churches.update(editing.id, payload);
        toast.success('Church updated');
      } else {
        await api.churches.create(payload);
        toast.success('Church created');
      }
      setModalOpen(false);
      fetchChurches();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Failed to save church.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.churches.delete(deleteTarget.id);
      toast.success('Church deleted');
      setDeleteTarget(null);
      fetchChurches();
    } catch (err) {
      toast.error(
        'Cannot delete church',
        err instanceof ApiError ? err.message : 'Delete failed.'
      );
    } finally {
      setDeleting(false);
    }
  };

  const hasFilters = Boolean(search || zoneFilter || circuitFilter || paymentFilter !== 'all');

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-wide text-amber-950 sm:text-3xl">
            Churches &amp; Contribution Checklist
          </h1>
          <p className="mt-1 text-sm text-stone-500">
            Track church contribution payments across all NEMD local churches.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/settings" className="fi-btn-secondary">
            <SlidersHorizontal className="h-4 w-4 text-amber-700" />
            Default Fee
          </Link>
          <button type="button" onClick={openCreate} className="fi-btn-primary">
            <Plus className="h-4 w-4" />
            Add Church
          </button>
        </div>
      </div>

      {/* Checklist Progress Strip */}
      <div className="fi-card p-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-baseline gap-2.5">
              <span className="text-2xl font-extrabold tabular-nums text-stone-900">
                {checklistStats.paid}
              </span>
              <span className="text-sm font-medium text-stone-500 tabular-nums">
                of {checklistStats.total} churches paid ({checklistStats.pct}%)
              </span>
            </div>
            <p className="mt-0.5 text-xs text-stone-500">
              {checklistStats.unpaid} remaining unpaid
              {settings && settings.church_contribution_fee > 0
                ? ` · Default fee: ${formatCurrency(settings.church_contribution_fee)}`
                : ''}
            </p>
          </div>

          <div className="sm:text-right">
            <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Total Contributions Collected
            </p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-[#5a3208]">
              {formatCurrency(checklistStats.collected)}
            </p>
          </div>
        </div>
        <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-stone-100">
          <div
            className="h-full rounded-full bg-emerald-600 transition-all duration-500"
            style={{ width: `${checklistStats.pct}%` }}
          />
        </div>
      </div>

      {/* Filter Card */}
      <div className="fi-card p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="relative sm:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search church name..."
              className="fi-input pl-9"
            />
          </div>

          <div className="sm:col-span-3">
            <CustomSelect
              value={zoneFilter}
              onChange={(val) => {
                setZoneFilter(val);
                setCircuitFilter('');
              }}
              options={[
                { value: '', label: 'All Zones' },
                ...zones.map((z) => ({ value: String(z.id), label: z.zone_name })),
              ]}
              ariaLabel="Filter churches by zone"
            />
          </div>

          <div className="sm:col-span-3">
            <CustomSelect
              value={circuitFilter}
              onChange={setCircuitFilter}
              menuMinWidth={240}
              options={[
                { value: '', label: 'All Circuits' },
                ...filterCircuits.map((c) => ({
                  value: String(c.id),
                  label: c.circuit_name,
                })),
              ]}
              ariaLabel="Filter churches by circuit"
            />
          </div>

          {/* All / Paid / Unpaid segmented toggle */}
          <div className="flex items-center sm:col-span-2">
            <div className="grid w-full grid-cols-3 rounded-lg border border-stone-200 bg-stone-50 p-0.5 text-xs font-semibold">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'paid', label: 'Paid' },
                  { id: 'unpaid', label: 'Unpaid' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPaymentFilter(tab.id)}
                  className={`rounded-md py-1.5 transition ${
                    paymentFilter === tab.id
                      ? 'bg-white text-stone-900 shadow-sm'
                      : 'text-stone-500 hover:text-stone-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {hasFilters && (
          <div className="mt-3 flex items-center justify-between border-t border-stone-100 pt-2.5 text-xs text-stone-500">
            <span>
              Showing <strong className="text-stone-800">{visibleChurches.length}</strong> church
              {visibleChurches.length === 1 ? '' : 'es'}
            </span>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setDebouncedSearch('');
                setZoneFilter('');
                setCircuitFilter('');
                setPaymentFilter('all');
              }}
              className="inline-flex items-center gap-1.5 font-semibold text-amber-700 hover:text-amber-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Checklist Table */}
      <div className="fi-card overflow-hidden">
        {loading ? (
          <Spinner label="Loading churches..." />
        ) : visibleChurches.length === 0 ? (
          <EmptyState
            icon={<Building2 className="h-6 w-6" />}
            title="No churches found"
            description="Try adjusting your search or filter selections."
            action={
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setDebouncedSearch('');
                  setZoneFilter('');
                  setCircuitFilter('');
                  setPaymentFilter('all');
                }}
                className="fi-btn-secondary"
              >
                Clear Filters
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-stone-200/80 text-left text-sm">
              <thead className="bg-stone-50/70 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                <tr>
                  <th className="w-16 px-4 py-3 text-center">Paid</th>
                  <th className="px-4 py-3">Church &amp; District</th>
                  <th className="px-4 py-3 text-right">Delegates</th>
                  <th className="px-4 py-3">Contribution Details</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 bg-white">
                {pagedChurches.map((ch) => {
                  const isToggling = togglingIds.includes(ch.id);
                  return (
                    <tr
                      key={ch.id}
                      className={`transition hover:bg-amber-50/30 ${
                        ch.contribution_paid ? 'bg-emerald-50/20' : ''
                      }`}
                    >
                      <td className="px-4 py-3 text-center">
                        <button
                          type="button"
                          disabled={isToggling}
                          onClick={() => handleQuickToggleContribution(ch)}
                          aria-label={
                            ch.contribution_paid
                              ? `Mark ${ch.church_name} as unpaid`
                              : `Mark ${ch.church_name} as paid`
                          }
                          className={`inline-flex h-6 w-6 items-center justify-center rounded-md border transition disabled:opacity-50 ${
                            ch.contribution_paid
                              ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                              : 'border-stone-300 bg-white text-transparent hover:border-amber-500'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-stone-900">{ch.church_name}</div>
                        <div className="mt-0.5 text-xs text-stone-500">
                          <span className="font-medium text-stone-600">{ch.zone_name}</span>
                          <span className="mx-1.5 text-stone-300">·</span>
                          <span>{ch.circuit_name}</span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums text-stone-800">
                        {ch.delegates_count}
                      </td>
                      <td className="px-4 py-3">
                        {ch.contribution_paid ? (
                          <div>
                            <div className="flex flex-wrap items-baseline gap-x-2">
                              <span className="text-xs font-semibold text-emerald-700">
                                Paid
                              </span>
                              {ch.contribution_amount !== null && (
                                <span className="text-sm font-semibold tabular-nums text-stone-900">
                                  {formatCurrency(ch.contribution_amount)}
                                </span>
                              )}
                              {ch.contribution_paid_at && (
                                <span className="text-xs text-stone-400">
                                  · {formatDate(ch.contribution_paid_at)}
                                </span>
                              )}
                            </div>
                            {ch.contribution_receipt_number && (
                              <div className="mt-1">
                                <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50/80 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                                  OR/Receipt: {ch.contribution_receipt_number}
                                </span>
                              </div>
                            )}
                            {ch.contribution_notes && (
                              <p
                                className="mt-0.5 max-w-xs truncate text-xs text-stone-500"
                                title={ch.contribution_notes}
                              >
                                {ch.contribution_notes}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-stone-400">Unpaid</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openContribModal(ch)}
                            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 transition hover:border-amber-300 hover:bg-amber-50/70 hover:text-amber-900"
                            title="Record contribution amount or notes"
                          >
                            <Banknote className="h-3.5 w-3.5 text-stone-400" />
                            {ch.contribution_paid ? 'Edit Payment' : 'Record'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(ch)}
                            className="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
                            title="Edit church name/circuit"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(ch)}
                            className="rounded-lg p-1.5 text-stone-400 transition hover:bg-rose-50 hover:text-rose-600"
                            title="Delete church"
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
        )}
        {visibleChurches.length > PAGE_SIZE && (
          <div className="flex items-center justify-between gap-3 border-t border-amber-200/50 px-4 py-3 text-sm text-stone-600">
            <span className="tabular-nums">
              {(currentPage - 1) * PAGE_SIZE + 1}–
              {Math.min(currentPage * PAGE_SIZE, visibleChurches.length)} of {visibleChurches.length}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage(currentPage - 1)}
                disabled={currentPage <= 1}
                className="fi-btn-secondary"
              >
                Previous
              </button>
              <span className="tabular-nums">
                Page {currentPage} of {pageCount}
              </span>
              <button
                type="button"
                onClick={() => setPage(currentPage + 1)}
                disabled={currentPage >= pageCount}
                className="fi-btn-secondary"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Record / Edit Church Contribution Modal */}
      <Modal
        open={Boolean(contribTarget)}
        onClose={() => setContribTarget(null)}
        title="Church Contribution"
        description={
          contribTarget
            ? `${contribTarget.church_name} (${contribTarget.zone_name} · ${contribTarget.circuit_name})`
            : ''
        }
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setContribTarget(null)}
              disabled={savingContrib}
              className="fi-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="contrib-form"
              disabled={savingContrib}
              className="fi-btn-primary"
            >
              {savingContrib ? 'Saving...' : 'Save Payment'}
            </button>
          </>
        }
      >
        <form id="contrib-form" onSubmit={handleSaveContrib} className="space-y-4">
          {contribError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{contribError}</span>
            </div>
          )}

          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-stone-200 bg-stone-50/70 px-3.5 py-2.5 text-sm font-medium text-stone-800">
            <input
              type="checkbox"
              checked={contribPaid}
              onChange={(e) => {
                setContribPaid(e.target.checked);
                setContribError(null);
              }}
              className="h-4 w-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
            />
            Church contribution is PAID
          </label>

          <div>
            <label className="fi-label">Quick Presets (Program Design Sec. XII)</label>
            <div className="grid grid-cols-1 gap-1.5">
              <button
                type="button"
                disabled={!contribPaid}
                onClick={() => {
                  setContribPaid(true);
                  setContribAmount('700');
                }}
                className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  contribPaid && contribAmount === '700'
                    ? 'border-amber-500 bg-amber-50 text-amber-950 ring-1 ring-amber-500/30'
                    : 'border-stone-200 bg-white text-stone-700 hover:border-amber-300 hover:bg-amber-50/50'
                }`}
              >
                <span>₱700.00 — Established Church (NEMD)</span>
                <span className="tabular-nums text-amber-800">₱700</span>
              </button>
              <button
                type="button"
                disabled={!contribPaid}
                onClick={() => {
                  setContribPaid(true);
                  setContribAmount('500');
                }}
                className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  contribPaid && contribAmount === '500'
                    ? 'border-amber-500 bg-amber-50 text-amber-950 ring-1 ring-amber-500/30'
                    : 'border-stone-200 bg-white text-stone-700 hover:border-amber-300 hover:bg-amber-50/50'
                }`}
              >
                <span>₱500.00 — Church Planter / Planting</span>
                <span className="tabular-nums text-amber-800">₱500</span>
              </button>
              <button
                type="button"
                disabled={!contribPaid}
                onClick={() => {
                  setContribPaid(true);
                  window.setTimeout(() => contribAmountInputRef.current?.focus(), 0);
                }}
                className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  contribPaid && contribAmount !== '700' && contribAmount !== '500'
                    ? 'border-amber-500 bg-amber-50 text-amber-950 ring-1 ring-amber-500/30'
                    : 'border-stone-200 bg-white text-stone-700 hover:border-amber-300 hover:bg-amber-50/50'
                }`}
              >
                <span>Custom Amount</span>
                <span className="text-[11px] font-medium text-stone-500">Enter below</span>
              </button>
            </div>
          </div>

          <div>
            <label className="fi-label">Contribution Amount (PHP)</label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-2 text-sm font-semibold text-stone-400">
                ₱
              </span>
              <input
                ref={contribAmountInputRef}
                type="number"
                step="0.01"
                min={0}
                disabled={!contribPaid}
                placeholder="e.g. 700.00"
                className="fi-input pl-7 tabular-nums disabled:bg-stone-100 disabled:text-stone-400"
                value={contribAmount}
                onChange={(e) => setContribAmount(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="fi-label">
              Receipt Number {contribPaid && <span className="text-rose-500">*</span>}
            </label>
            <input
              type="text"
              required={contribPaid}
              disabled={!contribPaid}
              placeholder="e.g. OR-2026-0042"
              className="fi-input disabled:bg-stone-100 disabled:text-stone-400"
              value={contribReceiptNumber}
              onChange={(e) => {
                setContribReceiptNumber(e.target.value);
                if (contribError) setContribError(null);
              }}
            />
          </div>

          <div>
            <label className="fi-label">Notes (Optional)</label>
            <textarea
              rows={2}
              placeholder="Optional: received by, planter remarks..."
              className="fi-input"
              value={contribNotes}
              onChange={(e) => setContribNotes(e.target.value)}
            />
          </div>
        </form>
      </Modal>

      {/* Add / Edit Church Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Church' : 'Add Church'}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              disabled={saving}
              className="fi-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="church-form"
              disabled={saving}
              className="fi-btn-primary"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Church'}
            </button>
          </>
        }
      >
        <form id="church-form" onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div>
            <label className="fi-label">Zone (filter circuits)</label>
            <CustomSelect
              value={modalZoneId}
              onChange={(val) => {
                setModalZoneId(val);
                setModalCircuitId('');
              }}
              options={[
                { value: '', label: 'All Zones' },
                ...zones.map((z) => ({ value: String(z.id), label: z.zone_name })),
              ]}
              ariaLabel="Zone"
            />
          </div>

          <div>
            <label className="fi-label">
              Circuit <span className="text-rose-500">*</span>
            </label>
            <CustomSelect
              value={modalCircuitId}
              onChange={setModalCircuitId}
              placeholder="Select Circuit"
              searchable={modalCircuits.length >= 6}
              options={modalCircuits.map((c) => ({
                value: String(c.id),
                label: c.circuit_name,
                sublabel: c.zone_name,
              }))}
              ariaLabel="Circuit"
            />
          </div>

          <div>
            <label className="fi-label">
              Church Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Tagum Alliance Gospel Church"
              className="fi-input"
              value={churchName}
              onChange={(e) => setChurchName(e.target.value)}
            />
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title="Delete Church"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.church_name}"? Churches with existing delegates may fail to delete.`
            : ''
        }
        confirmLabel="Delete"
      />
    </div>
  );
};
