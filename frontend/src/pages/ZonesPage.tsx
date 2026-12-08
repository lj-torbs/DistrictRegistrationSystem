import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  GitBranch,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { Zone } from '../types';
import { ZonePill } from '../components/ui/Badges';
import { EmptyState } from '../components/ui/EmptyState';
import { Spinner } from '../components/ui/Spinner';
import { Modal } from '../components/ui/Modal';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { useToast } from '../context/ToastContext';

export const ZonesPage: React.FC = () => {
  const toast = useToast();
  const [zones, setZones] = useState<Zone[]>([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Zone | null>(null);
  const [zoneName, setZoneName] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Zone | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(t);
  }, [search]);

  const fetchZones = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.zones.list(debouncedSearch || undefined);
      setZones(data);
    } catch {
      toast.error('Failed to load zones');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, toast]);

  useEffect(() => {
    fetchZones();
  }, [fetchZones]);

  const openCreate = () => {
    setEditing(null);
    setZoneName('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (z: Zone) => {
    setEditing(z);
    setZoneName(z.zone_name);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      if (editing) {
        await api.zones.update(editing.id, zoneName.trim());
        toast.success('Zone updated');
      } else {
        await api.zones.create(zoneName.trim());
        toast.success('Zone created');
      }
      setModalOpen(false);
      fetchZones();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Failed to save zone.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.zones.delete(deleteTarget.id);
      toast.success('Zone deleted');
      setDeleteTarget(null);
      fetchZones();
    } catch (err) {
      toast.error(
        'Cannot delete zone',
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
          <h1 className="font-display text-2xl font-bold tracking-wide text-amber-950 sm:text-3xl">Zones</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage NEMD geographical zones and monitor circuit &amp; delegate totals.
          </p>
        </div>
        <button type="button" onClick={openCreate} className="fi-btn-primary">
          <Plus className="h-4 w-4" />
          Add Zone
        </button>
      </div>

      <div className="fi-card p-4">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search zones..."
            className="fi-input pl-9"
          />
        </div>
      </div>

      <div className="fi-card overflow-hidden">
        {loading ? (
          <Spinner label="Loading zones..." />
        ) : zones.length === 0 ? (
          <EmptyState
            icon={<MapPin className="h-6 w-6" />}
            title="No zones found"
            description="Add a zone to organize circuits and churches."
            action={
              <button type="button" onClick={openCreate} className="fi-btn-primary">
                <Plus className="h-4 w-4" />
                Add Zone
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200/80 text-left text-sm">
              <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-3.5">Zone</th>
                  <th className="px-6 py-3.5">Circuits</th>
                  <th className="px-6 py-3.5">Delegates</th>
                  <th className="px-6 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {zones.map((z) => (
                  <tr key={z.id} className="transition hover:bg-slate-50/70">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2.5">
                        <ZonePill zoneName={z.zone_name} />
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700">
                        <GitBranch className="h-4 w-4 text-slate-400" />
                        {z.circuits_count}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                        <Users className="h-4 w-4 text-amber-600" />
                        {z.delegates_count}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(z)}
                          className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-amber-600"
                          title="Edit zone"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(z)}
                          className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
                          title="Delete zone"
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
        title={editing ? 'Edit Zone' : 'Add Zone'}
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
              form="zone-form"
              disabled={saving}
              className="fi-btn-primary"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Zone'}
            </button>
          </>
        }
      >
        <form id="zone-form" onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}
          <div>
            <label className="fi-label">
              Zone Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Zone 5"
              className="fi-input"
              value={zoneName}
              onChange={(e) => setZoneName(e.target.value)}
            />
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title="Delete Zone"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.zone_name}"? Zones with existing circuits or delegates may fail to delete.`
            : ''
        }
        confirmLabel="Delete"
      />
    </div>
  );
};
