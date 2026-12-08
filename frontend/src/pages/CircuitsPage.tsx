import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  GitBranch,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { Circuit, Zone } from '../types';
import { ZonePill } from '../components/ui/Badges';
import { CustomSelect } from '../components/ui/CustomSelect';
import { EmptyState } from '../components/ui/EmptyState';
import { Spinner } from '../components/ui/Spinner';
import { Modal } from '../components/ui/Modal';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { useToast } from '../context/ToastContext';

export const CircuitsPage: React.FC = () => {
  const toast = useToast();
  const [zones, setZones] = useState<Zone[]>([]);
  const [circuits, setCircuits] = useState<Circuit[]>([]);
  const [zoneFilter, setZoneFilter] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Circuit | null>(null);
  const [circuitName, setCircuitName] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Circuit | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(t);
  }, [search]);

  useEffect(() => {
    api.zones
      .list()
      .then(setZones)
      .catch(() => {});
  }, []);

  const fetchCircuits = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.circuits.list({
        zone_id: zoneFilter || undefined,
        search: debouncedSearch || undefined,
      });
      setCircuits(data);
    } catch {
      toast.error('Failed to load circuits');
    } finally {
      setLoading(false);
    }
  }, [zoneFilter, debouncedSearch, toast]);

  useEffect(() => {
    fetchCircuits();
  }, [fetchCircuits]);

  const openCreate = () => {
    setEditing(null);
    setCircuitName('');
    setZoneId(zoneFilter || (zones[0] ? String(zones[0].id) : ''));
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (c: Circuit) => {
    setEditing(c);
    setCircuitName(c.circuit_name);
    setZoneId(String(c.zone_id));
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!zoneId) {
      setFormError('Please select a zone.');
      return;
    }
    setSaving(true);
    try {
      const payload = { circuit_name: circuitName.trim(), zone_id: Number(zoneId) };
      if (editing) {
        await api.circuits.update(editing.id, payload);
        toast.success('Circuit updated');
      } else {
        await api.circuits.create(payload);
        toast.success('Circuit created');
      }
      setModalOpen(false);
      fetchCircuits();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Failed to save circuit.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.circuits.delete(deleteTarget.id);
      toast.success('Circuit deleted');
      setDeleteTarget(null);
      fetchCircuits();
    } catch (err) {
      toast.error(
        'Cannot delete circuit',
        err instanceof ApiError ? err.message : 'Delete failed.'
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-wide text-amber-950 sm:text-3xl">
            Circuits &amp; Clusters
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage district circuits under each zone and track church participation.
          </p>
        </div>
        <button type="button" onClick={openCreate} className="fi-btn-primary">
          <Plus className="h-4 w-4" />
          Add Circuit
        </button>
      </div>

      <div className="fi-card p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search circuits..."
              className="fi-input pl-9"
            />
          </div>
          <CustomSelect
            value={zoneFilter}
            onChange={setZoneFilter}
            options={[
              { value: '', label: 'All Zones' },
              ...zones.map((z) => ({ value: String(z.id), label: z.zone_name })),
            ]}
            ariaLabel="Filter circuits by zone"
          />
        </div>
      </div>

      <div className="fi-card overflow-hidden">
        {loading ? (
          <Spinner label="Loading circuits..." />
        ) : circuits.length === 0 ? (
          <EmptyState
            icon={<GitBranch className="h-6 w-6" />}
            title="No circuits found"
            description="Adjust your zone filter or create a new circuit."
            action={
              <button type="button" onClick={openCreate} className="fi-btn-primary">
                <Plus className="h-4 w-4" />
                Add Circuit
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200/80 text-left text-sm">
              <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-3.5">Circuit Name</th>
                  <th className="px-6 py-3.5">Zone</th>
                  <th className="px-6 py-3.5">Churches</th>
                  <th className="px-6 py-3.5">Delegates</th>
                  <th className="px-6 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {circuits.map((c) => (
                  <tr key={c.id} className="transition hover:bg-slate-50/70">
                    <td className="px-6 py-4 font-semibold text-slate-900">
                      {c.circuit_name}
                    </td>
                    <td className="px-6 py-4">
                      <ZonePill zoneName={c.zone_name} />
                    </td>
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700">
                        <Building2 className="h-4 w-4 text-slate-400" />
                        {c.churches_count}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                        <Users className="h-4 w-4 text-amber-600" />
                        {c.delegates_count}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-amber-600"
                          title="Edit circuit"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(c)}
                          className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
                          title="Delete circuit"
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
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Circuit' : 'Add Circuit'}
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
              form="circuit-form"
              disabled={saving}
              className="fi-btn-primary"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Circuit'}
            </button>
          </>
        }
      >
        <form id="circuit-form" onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}
          <div>
            <label className="fi-label">
              Zone <span className="text-rose-500">*</span>
            </label>
            <CustomSelect
              value={zoneId}
              onChange={setZoneId}
              placeholder="Select Zone"
              options={zones.map((z) => ({
                value: String(z.id),
                label: z.zone_name,
              }))}
              ariaLabel="Zone"
            />
          </div>
          <div>
            <label className="fi-label">
              Circuit / Cluster Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Mt. Olives"
              className="fi-input"
              value={circuitName}
              onChange={(e) => setCircuitName(e.target.value)}
            />
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title="Delete Circuit"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.circuit_name}"? Circuits with existing churches or delegates may fail to delete.`
            : ''
        }
        confirmLabel="Delete"
      />
    </div>
  );
};
