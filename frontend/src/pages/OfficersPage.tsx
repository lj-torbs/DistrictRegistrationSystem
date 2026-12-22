import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type {
  Officer,
  OfficerCreatePayload,
  OfficerUpdatePayload,
} from '../types';
import { CustomSelect, type SelectOption } from '../components/ui/CustomSelect';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { Spinner } from '../components/ui/Spinner';
import { formatDate } from '../utils/format';

const STATUS_FILTER_OPTIONS: SelectOption[] = [
  { value: '', label: 'All Statuses' },
  { value: 'active', label: 'Active Only' },
  { value: 'inactive', label: 'Inactive Only' },
];

const ACCESS_LEVEL_OPTIONS: SelectOption[] = [
  {
    value: 'false',
    label: 'Standard Officer',
    sublabel: 'Registration, delegates, churches & cash flow',
  },
  {
    value: 'true',
    label: 'Administrator',
    sublabel: 'Full access including officer management',
  },
];

const ACTIVE_STATUS_OPTIONS: SelectOption[] = [
  {
    value: 'true',
    label: 'Active',
    sublabel: 'Account can sign in and access the portal',
  },
  {
    value: 'false',
    label: 'Inactive',
    sublabel: 'Sign-in disabled; existing sessions blocked',
  },
];

const ROLE_PRESETS = ['Treasurer', 'Secretariat', 'Registration Desk', 'System Admin'];

export const OfficersPage: React.FC = () => {
  const { user } = useAuth();
  const toast = useToast();

  // Data & Filters
  const [officers, setOfficers] = useState<Officer[]>([]);
  const [allOfficers, setAllOfficers] = useState<Officer[]>([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  // Add / Edit Modal state
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingOfficer, setEditingOfficer] = useState<Officer | null>(null);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [roleLabel, setRoleLabel] = useState('');
  const [isAdminValue, setIsAdminValue] = useState('false');
  const [canViewFinanceValue, setCanViewFinanceValue] = useState('true');
  const [canToggleFoodValue, setCanToggleFoodValue] = useState('false');
  const [isActiveValue, setIsActiveValue] = useState('true');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [showCreateConfirm, setShowCreateConfirm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);

  // Reset Password Modal state
  const [resetTarget, setResetTarget] = useState<Officer | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resettingPassword, setResettingPassword] = useState(false);

  // Delete ConfirmModal state
  const [deleteTarget, setDeleteTarget] = useState<Officer | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const fetchSummaryCounts = useCallback(async () => {
    try {
      const list = await api.officers.list();
      setAllOfficers(list);
    } catch {
      // Errors are surfaced by the primary list fetch
    }
  }, []);

  const fetchOfficers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.officers.list({
        search: debouncedSearch || undefined,
        status: statusFilter || undefined,
      });
      setOfficers(data);
      if (!debouncedSearch && !statusFilter) {
        setAllOfficers(data);
      }
    } catch (err) {
      toast.error(
        'Failed to load officers',
        err instanceof ApiError ? err.message : 'Unable to retrieve officer accounts.'
      );
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, toast]);

  useEffect(() => {
    fetchOfficers();
  }, [fetchOfficers]);

  useEffect(() => {
    fetchSummaryCounts();
  }, [fetchSummaryCounts]);

  const kpis = useMemo(() => {
    const source = allOfficers.length > 0 || (!debouncedSearch && !statusFilter) ? allOfficers : officers;
    const total = source.length;
    const active = source.filter((o) => o.is_active).length;
    const admins = source.filter((o) => o.is_admin).length;
    return { total, active, admins };
  }, [allOfficers, officers, debouncedSearch, statusFilter]);

  const openCreateModal = () => {
    setEditingOfficer(null);
    setFullName('');
    setUsername('');
    setRoleLabel('');
    setIsAdminValue('false');
    setCanViewFinanceValue('true');
    setCanToggleFoodValue('false');
    setIsActiveValue('true');
    setPassword('');
    setConfirmPassword('');
    setShowCreatePassword(false);
    setShowCreateConfirm(false);
    setFormError(null);
    setFormModalOpen(true);
  };

  const openEditModal = (officer: Officer) => {
    setEditingOfficer(officer);
    setFullName(officer.name);
    setUsername(officer.email);
    setRoleLabel(officer.role_label || '');
    setIsAdminValue(officer.is_admin ? 'true' : 'false');
    setCanViewFinanceValue(officer.is_admin || officer.can_view_finance !== false ? 'true' : 'false');
    setCanToggleFoodValue(officer.is_admin || officer.can_toggle_food === true ? 'true' : 'false');
    setIsActiveValue(officer.is_active ? 'true' : 'false');
    setPassword('');
    setConfirmPassword('');
    setFormError(null);
    setFormModalOpen(true);
  };

  const openResetModal = (officer: Officer) => {
    setResetTarget(officer);
    setNewPassword('');
    setConfirmNewPassword('');
    setShowNewPassword(false);
    setShowConfirmNewPassword(false);
    setResetError(null);
  };

  const isEditingSelf = Boolean(editingOfficer && user && editingOfficer.id === user.id);

  const handleSaveOfficer = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = fullName.trim();
    const normalizedUsername = username.trim().toLowerCase();
    const trimmedRole = roleLabel.trim();

    if (!trimmedName) {
      setFormError('Full name is required.');
      return;
    }
    if (normalizedUsername.length < 2) {
      setFormError('Username must be at least 2 characters.');
      return;
    }
    if (/\s/.test(normalizedUsername)) {
      setFormError('Username cannot contain spaces.');
      return;
    }

    if (!editingOfficer) {
      if (password.length < 10) {
        setFormError('Password must be at least 10 characters.');
        return;
      }
      if (!password.trim()) {
        setFormError('Password cannot be blank spaces.');
        return;
      }
      if (password !== confirmPassword) {
        setFormError('Password and confirmation do not match.');
        return;
      }
    }

    setSavingForm(true);
    try {
      if (editingOfficer) {
        const payload: OfficerUpdatePayload = {
          name: trimmedName,
          email: normalizedUsername,
          role_label: trimmedRole ? trimmedRole : null,
          is_admin: isAdminValue === 'true',
          can_view_finance: isAdminValue === 'true' ? true : canViewFinanceValue === 'true',
          can_toggle_food: isAdminValue === 'true' ? true : canToggleFoodValue === 'true',
          is_active: isActiveValue === 'true',
        };
        await api.officers.update(editingOfficer.id, payload);
        toast.success('Officer updated', `${trimmedName} has been updated.`);
      } else {
        const payload: OfficerCreatePayload = {
          name: trimmedName,
          email: normalizedUsername,
          password,
          role_label: trimmedRole ? trimmedRole : null,
          is_admin: isAdminValue === 'true',
          can_view_finance: isAdminValue === 'true' ? true : canViewFinanceValue === 'true',
          can_toggle_food: isAdminValue === 'true' ? true : canToggleFoodValue === 'true',
          is_active: isActiveValue === 'true',
        };
        await api.officers.create(payload);
        toast.success('Officer created', `${trimmedName} can now sign in.`);
      }
      setFormModalOpen(false);
      await Promise.all([fetchOfficers(), fetchSummaryCounts()]);
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : 'Unable to save officer account.'
      );
    } finally {
      setSavingForm(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError(null);

    if (newPassword.length < 10) {
      setResetError('New password must be at least 10 characters.');
      return;
    }
    if (!newPassword.trim()) {
      setResetError('New password cannot be blank spaces.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setResetError('New password and confirmation do not match.');
      return;
    }

    setResettingPassword(true);
    try {
      await api.officers.resetPassword(resetTarget.id, newPassword);
      toast.success(
        'Password updated',
        `Password reset for ${resetTarget.name} (${resetTarget.email}).`
      );
      setResetTarget(null);
    } catch (err) {
      setResetError(
        err instanceof ApiError ? err.message : 'Unable to reset officer password.'
      );
    } finally {
      setResettingPassword(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.officers.delete(deleteTarget.id);
      toast.success('Officer deleted', `${deleteTarget.name} has been removed.`);
      setDeleteTarget(null);
      await Promise.all([fetchOfficers(), fetchSummaryCounts()]);
    } catch (err) {
      toast.error(
        'Cannot delete officer',
        err instanceof ApiError ? err.message : 'Failed to delete officer account.'
      );
    } finally {
      setDeleting(false);
    }
  };

  const hasFilters = Boolean(debouncedSearch || statusFilter);

  return (
    <div className="space-y-5">
      {/* Header + Add Officer CTA */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#5a3208]">
            Officer Management
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Manage staff, treasurer, and administrator accounts for SIDLAK 2026.
          </p>
        </div>
        <button type="button" onClick={openCreateModal} className="fi-btn-primary">
          <Plus className="h-4 w-4" />
          Add Officer
        </button>
      </div>

      {/* KPI Strip (3 cards) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="fi-card flex items-center justify-between p-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Total Accounts
            </p>
            <p className="mt-1.5 font-display text-2xl font-bold text-[#5a3208]">
              {kpis.total}
            </p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-700">
            <Users className="h-5 w-5" />
          </div>
        </div>

        <div className="fi-card flex items-center justify-between p-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Active Accounts
            </p>
            <p className="mt-1.5 font-display text-2xl font-bold text-emerald-700">
              {kpis.active}
            </p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700">
            <UserCheck className="h-5 w-5" />
          </div>
        </div>

        <div className="fi-card flex items-center justify-between p-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Administrators
            </p>
            <p className="mt-1.5 font-display text-2xl font-bold text-amber-700">
              {kpis.admins}
            </p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-300/80 bg-gradient-to-br from-amber-100 to-yellow-50 text-amber-800">
            <ShieldCheck className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* Search & Status Filter */}
      <div className="fi-card p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, username, or title..."
              className="fi-input pl-9 pr-8"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-2 rounded p-0.5 text-stone-400 hover:bg-amber-50 hover:text-stone-700"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="w-full sm:w-52">
            <CustomSelect
              value={statusFilter}
              onChange={setStatusFilter}
              options={STATUS_FILTER_OPTIONS}
              placeholder="All Statuses"
              ariaLabel="Filter by officer status"
            />
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('');
              }}
              className="fi-btn-secondary shrink-0 px-3 py-2 text-xs"
            >
              Clear Filters
            </button>
          )}
        </div>
      </div>

      {/* Officers Table */}
      <div className="fi-card overflow-hidden">
        {loading ? (
          <Spinner label="Loading officer accounts..." />
        ) : officers.length === 0 ? (
          <EmptyState
            icon={<UserCog className="h-6 w-6" />}
            title={hasFilters ? 'No matching officers' : 'No officer accounts found'}
            description={
              hasFilters
                ? 'Try adjusting your search query or status filter.'
                : 'Add your first staff or administrator account to get started.'
            }
            action={
              hasFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('');
                  }}
                  className="fi-btn-secondary"
                >
                  Reset Filters
                </button>
              ) : (
                <button type="button" onClick={openCreateModal} className="fi-btn-primary">
                  <Plus className="h-4 w-4" />
                  Add Officer
                </button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-amber-200/70 text-left text-sm">
              <thead className="bg-amber-50/60 text-xs font-semibold uppercase tracking-wider text-amber-900/70">
                <tr>
                  <th className="px-6 py-3.5">Officer</th>
                  <th className="px-6 py-3.5">Username</th>
                  <th className="px-6 py-3.5">Role</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5">Created</th>
                  <th className="px-6 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100/80 bg-white">
                {officers.map((officer) => {
                  const isSelf = Boolean(user && officer.id === user.id);
                  return (
                    <tr
                      key={officer.id}
                      className="transition hover:bg-amber-50/40"
                    >
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold shadow-sm ${
                              officer.is_admin
                                ? 'sidlak-sunburst text-white'
                                : 'border border-amber-200 bg-amber-50 text-amber-800'
                            }`}
                          >
                            {officer.name
                              .split(' ')
                              .map((part) => part[0])
                              .join('')
                              .slice(0, 2)
                              .toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-stone-900">
                                {officer.name}
                              </span>
                              {isSelf && (
                                <span className="inline-flex items-center rounded-full border border-amber-300/80 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                  (You)
                                </span>
                              )}
                            </div>
                            {officer.role_label && (
                              <p className="mt-0.5 text-xs text-stone-500">
                                {officer.role_label}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-6 py-4">
                        <span className="rounded-md bg-stone-100/80 px-2 py-1 font-mono text-xs text-stone-700">
                          {officer.email}
                        </span>
                      </td>

                      <td className="px-6 py-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {officer.is_admin ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/90 bg-gradient-to-r from-amber-100/90 to-yellow-50 px-2.5 py-0.5 text-xs font-semibold text-[#7a440b]">
                              <ShieldCheck className="h-3.5 w-3.5 text-amber-600" />
                              Admin
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700">
                              <Shield className="h-3.5 w-3.5 text-stone-500" />
                              Officer
                            </span>
                          )}
                          {!officer.is_admin && officer.can_view_finance === false && (
                            <span className="inline-flex items-center rounded-full border border-stone-200 bg-stone-50 px-2 py-0.5 text-[11px] font-medium text-stone-500">
                              Counts only
                            </span>
                          )}
                          {!officer.is_admin && officer.can_toggle_food && (
                            <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                              Food option
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-6 py-4">
                        {officer.is_active ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
                            Inactive
                          </span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-6 py-4 text-xs text-stone-500">
                        {formatDate(officer.created_at)}
                      </td>

                      <td className="px-6 py-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(officer)}
                            className="rounded-lg p-1.5 text-stone-500 transition hover:bg-amber-50 hover:text-amber-700"
                            title="Edit officer"
                            aria-label={`Edit ${officer.name}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openResetModal(officer)}
                            className="rounded-lg p-1.5 text-stone-500 transition hover:bg-amber-50 hover:text-amber-700"
                            title="Reset password"
                            aria-label={`Reset password for ${officer.name}`}
                          >
                            <KeyRound className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => setDeleteTarget(officer)}
                            className={`rounded-lg p-1.5 transition ${
                              isSelf
                                ? 'cursor-not-allowed text-stone-300'
                                : 'text-stone-500 hover:bg-rose-50 hover:text-rose-600'
                            }`}
                            title={
                              isSelf
                                ? 'You cannot delete your own account'
                                : 'Delete officer'
                            }
                            aria-label={`Delete ${officer.name}`}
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
      </div>

      {/* Add / Edit Officer Modal */}
      <Modal
        open={formModalOpen}
        onClose={() => !savingForm && setFormModalOpen(false)}
        title={editingOfficer ? 'Edit Officer Account' : 'Add Officer Account'}
        description={
          editingOfficer
            ? `Update profile, role, and access level for ${editingOfficer.name}.`
            : 'Provision a new staff, treasurer, or administrator account.'
        }
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormModalOpen(false)}
              disabled={savingForm}
              className="fi-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="officer-form"
              disabled={savingForm}
              className="fi-btn-primary"
            >
              {savingForm
                ? 'Saving...'
                : editingOfficer
                  ? 'Save Changes'
                  : 'Create Officer'}
            </button>
          </>
        }
      >
        <form id="officer-form" onSubmit={handleSaveOfficer} className="space-y-4">
          {formError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="officer-name" className="fi-label">
                Full Name <span className="text-rose-500">*</span>
              </label>
              <input
                id="officer-name"
                type="text"
                required
                maxLength={150}
                placeholder="e.g. Jane Santos"
                className="fi-input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="officer-username" className="fi-label">
                Username <span className="text-rose-500">*</span>
              </label>
              <input
                id="officer-username"
                type="text"
                required
                minLength={2}
                maxLength={255}
                placeholder="e.g. treasurer.jane"
                className="fi-input"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label htmlFor="officer-role-label" className="fi-label">
              Role / Title Label <span className="text-xs font-normal text-stone-400">(optional)</span>
            </label>
            <input
              id="officer-role-label"
              type="text"
              maxLength={80}
              placeholder="e.g. Treasurer, Secretariat, Registration Desk"
              className="fi-input"
              value={roleLabel}
              onChange={(e) => setRoleLabel(e.target.value)}
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {ROLE_PRESETS.map((preset) => {
                const active = roleLabel.trim().toLowerCase() === preset.toLowerCase();
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRoleLabel(preset)}
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition ${
                      active
                        ? 'border-amber-400 bg-amber-100 text-[#7a440b]'
                        : 'border-amber-200/80 bg-amber-50/50 text-stone-600 hover:border-amber-300 hover:bg-amber-50'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="fi-label">Access Level</label>
              <CustomSelect
                value={isAdminValue}
                onChange={(val) => {
                  setIsAdminValue(val);
                  if (val === 'true') {
                    setCanViewFinanceValue('true');
                    setCanToggleFoodValue('true');
                  }
                }}
                options={ACCESS_LEVEL_OPTIONS}
                disabled={isEditingSelf}
                ariaLabel="Access Level"
              />
              {isEditingSelf && (
                <p className="mt-1 text-[11px] text-amber-800/80">
                  You cannot change your own administrator privileges.
                </p>
              )}
            </div>

            <div>
              <label className="fi-label">Account Status</label>
              <CustomSelect
                value={isActiveValue}
                onChange={setIsActiveValue}
                options={ACTIVE_STATUS_OPTIONS}
                disabled={isEditingSelf}
                ariaLabel="Account Status"
              />
              {isEditingSelf && (
                <p className="mt-1 text-[11px] text-amber-800/80">
                  You cannot deactivate your own account.
                </p>
              )}
            </div>
          </div>

          <div>
            <label className="fi-label">Finance &amp; Cash Flow Access (Officer / DYD)</label>
            <CustomSelect
              value={isAdminValue === 'true' ? 'true' : canViewFinanceValue}
              onChange={setCanViewFinanceValue}
              disabled={isAdminValue === 'true'}
              options={[
                {
                  value: 'true',
                  label: 'Allowed — Can view Finance, Cash Flow & Totals',
                },
                {
                  value: 'false',
                  label: 'Restricted — Registration counts only (no ₱ totals)',
                },
              ]}
              ariaLabel="Finance & Cash Flow Access"
            />
            <p className="mt-1 text-[11px] text-stone-500">
              {isAdminValue === 'true'
                ? 'Administrators always have full Finance & Cash Flow access.'
                : 'Restrict encoders who only need delegate counts without seeing pesos or vouchers.'}
            </p>
          </div>

          <div>
            <label className="fi-label">Without-Food Registration (Registration Table)</label>
            <CustomSelect
              value={isAdminValue === 'true' ? 'true' : canToggleFoodValue}
              onChange={setCanToggleFoodValue}
              disabled={isAdminValue === 'true'}
              options={[
                {
                  value: 'true',
                  label: 'Allowed — Registration Committee / Table (can mark Without Food)',
                },
                {
                  value: 'false',
                  label: 'Disabled — Standard registration (With Food only)',
                },
              ]}
              ariaLabel="Without-Food Registration Access"
            />
            <p className="mt-1 text-[11px] text-stone-500">
              {isAdminValue === 'true'
                ? 'Administrators always have access to the Without Food option.'
                : 'Only enable this for Registration Committee / Registration Table accounts.'}
            </p>
          </div>

          {!editingOfficer && (
            <div className="grid grid-cols-1 gap-4 border-t border-amber-100 pt-4 sm:grid-cols-2">
              <div>
                <label htmlFor="officer-password" className="fi-label">
                  Password <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
                  <input
                    id="officer-password"
                    type={showCreatePassword ? 'text' : 'password'}
                    required
                    minLength={10}
                    maxLength={128}
                    placeholder="Minimum 10 characters"
                    className="fi-input pl-9 pr-10"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreatePassword((prev) => !prev)}
                    className="absolute right-2.5 top-2 rounded-md p-1 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
                    aria-label={showCreatePassword ? 'Hide password' : 'Show password'}
                  >
                    {showCreatePassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="officer-confirm-password" className="fi-label">
                  Confirm Password <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
                  <input
                    id="officer-confirm-password"
                    type={showCreateConfirm ? 'text' : 'password'}
                    required
                    minLength={10}
                    maxLength={128}
                    placeholder="Re-enter password"
                    className="fi-input pl-9 pr-10"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreateConfirm((prev) => !prev)}
                    className="absolute right-2.5 top-2 rounded-md p-1 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
                    aria-label={
                      showCreateConfirm ? 'Hide confirm password' : 'Show confirm password'
                    }
                  >
                    {showCreateConfirm ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => !resettingPassword && setResetTarget(null)}
        title="Reset Officer Password"
        description={
          resetTarget
            ? `Set a new password for ${resetTarget.name} (${resetTarget.email}).`
            : undefined
        }
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setResetTarget(null)}
              disabled={resettingPassword}
              className="fi-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="reset-password-form"
              disabled={resettingPassword}
              className="fi-btn-primary"
            >
              {resettingPassword ? 'Updating...' : 'Update Password'}
            </button>
          </>
        }
      >
        <form
          id="reset-password-form"
          onSubmit={handleResetPassword}
          className="space-y-4"
        >
          {resetError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{resetError}</span>
            </div>
          )}

          <div>
            <label htmlFor="reset-new-password" className="fi-label">
              New Password <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
              <input
                id="reset-new-password"
                type={showNewPassword ? 'text' : 'password'}
                required
                minLength={10}
                maxLength={128}
                placeholder="Minimum 10 characters"
                className="fi-input pl-9 pr-10"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((prev) => !prev)}
                className="absolute right-2.5 top-2 rounded-md p-1 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
                aria-label={showNewPassword ? 'Hide password' : 'Show password'}
              >
                {showNewPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="reset-confirm-password" className="fi-label">
              Confirm New Password <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
              <input
                id="reset-confirm-password"
                type={showConfirmNewPassword ? 'text' : 'password'}
                required
                minLength={10}
                maxLength={128}
                placeholder="Re-enter new password"
                className="fi-input pl-9 pr-10"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowConfirmNewPassword((prev) => !prev)}
                className="absolute right-2.5 top-2 rounded-md p-1 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
                aria-label={
                  showConfirmNewPassword
                    ? 'Hide confirm password'
                    : 'Show confirm password'
                }
              >
                {showConfirmNewPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Delete Officer ConfirmModal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        variant="danger"
        title="Delete Officer Account"
        message={
          deleteTarget
            ? `Permanently delete officer "${deleteTarget.name}" (${deleteTarget.email})? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete Officer"
      />
    </div>
  );
};
