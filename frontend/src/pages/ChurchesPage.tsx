import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { Church, Circuit, Zone } from '../types';
import { ZonePill } from '../components/ui/Badges';
import { CustomSelect } from '../components/ui/CustomSelect';
import { EmptyState } from '../components/ui/EmptyState';
import { Spinner } from '../components/ui/Spinner';
import { Modal } from '../components/ui/Modal';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { useToast } from '../context/ToastContext';

export const ChurchesPage: React.FC = () => {
  const toast = useToast();
  const [zones, setZones] = useState<Zone[]>([]);
  const [filterCircuits, setFilterCircuits] = useState<Circuit[]>([]);
  const [allCircuits, setAllCircuits] = useState<Circuit[]>([]);
  const [churches, setChurches] = useState<Church[]>([]);

  const [zoneFilter, setZoneFilter] = useState('');
  const [circuitFilter, setCircuitFilter] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Church | null>(null);
  const [churchName, setChurchName] = useState('');
  const [modalZoneId, setModalZoneId] = useState('');
  const [modalCircuitId, setModalCircuitId] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Church | null>(null);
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
    api.circuits
      .list()
      .then(setAllCircuits)
      .catch(() => {});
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

  const modalCircuits = modalZoneId
    ? allCircuits.filter((c) => String(c.zone_id) === modalZoneId)
    : allCircuits;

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

  const hasFilters = Boolean(search || zoneFilter || circuitFilter);

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Churches</h1>
          <p className="mt-1 text-sm text-slate-500">
            Directory of {churches.length} local churches across NEMD zones and circuits.
          </p>
        </div>
        <button type="button" onClick={openCreate} className="fi-btn-primary">
          <Plus className="h-4 w-4" />
          Add Church
        </button>
      </div>

      <div className="fi-card p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search church name..."
              className="fi-input pl-9"
            />
          </div>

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

        {hasFilters && (
          <div className="mt-3 flex justify-end border-t border-slate-100 pt-2.5">
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setDebouncedSearch('');
                setZoneFilter('');
                setCircuitFilter('');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 hover:text-amber-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Filters
            </button>
          </div>
        )}
      </div>

      <div className="fi-card overflow-hidden">
        {loading ? (
          <Spinner label="Loading churches..." />
        ) : churches.length === 0 ? (
          <EmptyState
            icon={<Building2 className="h-6 w-6" />}
            title="No churches found"
            description="Try adjusting your search or filter selections."
            action={
              <button type="button" onClick={openCreate} className="fi-btn-primary">
                <Plus className="h-4 w-4" />
                Add Church
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200/80 text-left text-sm">
              <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-3.5">Church Name</th>
                  <th className="px-6 py-3.5">Circuit</th>
                  <th className="px-6 py-3.5">Zone</th>
                  <th className="px-6 py-3.5">Delegates</th>
                  <th className="px-6 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {churches.map((ch) => (
                  <tr key={ch.id} className="transition hover:bg-slate-50/70">
                    <td className="px-6 py-3.5 font-semibold text-slate-900">
                      {ch.church_name}
                    </td>
                    <td className="px-6 py-3.5 text-slate-700">{ch.circuit_name}</td>
                    <td className="px-6 py-3.5">
                      <ZonePill zoneName={ch.zone_name} />
                    </td>
                    <td className="px-6 py-3.5">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                        <Users className="h-4 w-4 text-amber-600" />
                        {ch.delegates_count}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(ch)}
                          className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-amber-600"
                          title="Edit church"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(ch)}
                          className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
                          title="Delete church"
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
