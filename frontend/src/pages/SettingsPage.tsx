import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  Building2,
  CheckCircle2,
  Save,
  SlidersHorizontal,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { EventSettings } from '../types';
import { Spinner } from '../components/ui/Spinner';
import { useToast } from '../context/ToastContext';
import { formatCurrency, formatDateTime } from '../utils/format';

export const SettingsPage: React.FC = () => {
  const toast = useToast();
  const [settings, setSettings] = useState<EventSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [eventName, setEventName] = useState('');
  const [eventTagline, setEventTagline] = useState('');
  const [preRegFee, setPreRegFee] = useState('720');
  const [onsiteFee, setOnsiteFee] = useState('750');
  const [churchContributionFee, setChurchContributionFee] = useState('0');

  useEffect(() => {
    setLoading(true);
    api.settings
      .get()
      .then((data) => {
        setSettings(data);
        setEventName(data.event_name);
        setEventTagline(data.event_tagline);
        setPreRegFee(String(data.pre_reg_fee));
        setOnsiteFee(String(data.onsite_fee));
        setChurchContributionFee(String(data.church_contribution_fee));
      })
      .catch(() => {
        toast.error('Failed to load event settings');
      })
      .finally(() => setLoading(false));
  }, [toast]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedPre = Number(preRegFee);
    const parsedOnsite = Number(onsiteFee);
    const parsedChurch = Number(churchContributionFee || 0);

    if (Number.isNaN(parsedPre) || parsedPre < 0) {
      setError('Pre-registration fee must be a valid non-negative number.');
      return;
    }
    if (Number.isNaN(parsedOnsite) || parsedOnsite < 0) {
      setError('On-site registration fee must be a valid non-negative number.');
      return;
    }
    if (Number.isNaN(parsedChurch) || parsedChurch < 0) {
      setError('Default church contribution fee must be a valid non-negative number.');
      return;
    }
    if (!eventName.trim()) {
      setError('Event name is required.');
      return;
    }

    setSaving(true);
    try {
      const updated = await api.settings.update({
        event_name: eventName.trim(),
        event_tagline: eventTagline.trim(),
        pre_reg_fee: parsedPre,
        onsite_fee: parsedOnsite,
        church_contribution_fee: parsedChurch,
      });
      setSettings(updated);
      toast.success(
        'Settings saved',
        `Pre-Reg: ${formatCurrency(updated.pre_reg_fee)} · On-Site: ${formatCurrency(updated.onsite_fee)}`
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to save settings.';
      setError(msg);
      toast.error('Unable to save settings', msg);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <Spinner label="Loading event settings..." />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-stone-900">
          Event &amp; Fee Settings
        </h1>
        <p className="mt-1 text-sm text-stone-500">
          Configure dynamic registration fees and convention details so this system can be reused across future events.
        </p>
      </div>

      {/* Live Rate Overview */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="fi-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Pre-Registration Rate
            </span>
            <Banknote className="h-4 w-4 text-amber-700/70" />
          </div>
          <p className="mt-3 text-2xl font-extrabold tabular-nums text-stone-900">
            {formatCurrency(Number(preRegFee) || 0)}
          </p>
          <p className="mt-1 text-xs text-stone-500">Applied to online &amp; CSV pre-registrations</p>
        </div>

        <div className="fi-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              On-Site Rate
            </span>
            <Banknote className="h-4 w-4 text-amber-700/70" />
          </div>
          <p className="mt-3 text-2xl font-extrabold tabular-nums text-stone-900">
            {formatCurrency(Number(onsiteFee) || 0)}
          </p>
          <p className="mt-1 text-xs text-stone-500">Applied to walk-in &amp; batch registrations</p>
        </div>

        <div className="fi-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Default Church Contribution
            </span>
            <Building2 className="h-4 w-4 text-amber-700/70" />
          </div>
          <p className="mt-3 text-2xl font-extrabold tabular-nums text-stone-900">
            {Number(churchContributionFee) > 0
              ? formatCurrency(Number(churchContributionFee))
              : 'Custom per church'}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            Auto-filled when marking a church paid
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="fi-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-stone-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="h-4 w-4 text-amber-700" />
            <h2 className="text-base font-bold text-stone-900">Registration Rates &amp; Event Info</h2>
          </div>
          {settings?.updated_at && (
            <span className="text-xs text-stone-400">
              Last updated {formatDateTime(settings.updated_at)}
            </span>
          )}
        </div>

        <div className="space-y-6 p-6">
          {error && (
            <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Fees Grid */}
          <div>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-stone-500">
              Registration Fees (PHP)
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="fi-label">
                  Pre-Registration Fee (PHP) <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-2 text-sm font-semibold text-stone-400">
                    ₱
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    required
                    value={preRegFee}
                    onChange={(e) => setPreRegFee(e.target.value)}
                    className="fi-input pl-7 tabular-nums"
                  />
                </div>
                <p className="mt-1 text-xs text-stone-400">
                  Shown on the public pre-registration portal.
                </p>
              </div>

              <div>
                <label className="fi-label">
                  On-Site Registration Fee (PHP) <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-2 text-sm font-semibold text-stone-400">
                    ₱
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    required
                    value={onsiteFee}
                    onChange={(e) => setOnsiteFee(e.target.value)}
                    className="fi-input pl-7 tabular-nums"
                  />
                </div>
                <p className="mt-1 text-xs text-stone-400">
                  Default fee for new walk-in / group delegates.
                </p>
              </div>

              <div>
                <label className="fi-label">Default Church Contribution (PHP)</label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-2 text-sm font-semibold text-stone-400">
                    ₱
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={churchContributionFee}
                    onChange={(e) => setChurchContributionFee(e.target.value)}
                    className="fi-input pl-7 tabular-nums"
                  />
                </div>
                <p className="mt-1 text-xs text-stone-400">
                  Optional. Set 0 to enter custom amounts per church.
                </p>
              </div>
            </div>
          </div>

          {/* Event Metadata */}
          <div className="border-t border-stone-100 pt-5">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-stone-500">
              Convention Details
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="fi-label">
                  Event Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  placeholder="e.g. SIDLAK 2026"
                  className="fi-input"
                />
              </div>
              <div>
                <label className="fi-label">Event Theme / Tagline</label>
                <input
                  type="text"
                  value={eventTagline}
                  onChange={(e) => setEventTagline(e.target.value)}
                  placeholder="e.g. Radiating Christ's Light in Every Season"
                  className="fi-input"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-200/80 bg-amber-50/50 px-4 py-3 text-xs text-stone-600 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>
                Existing delegates retain their originally recorded amount paid. Updating fees here immediately updates the default rate for all upcoming registrations.
              </span>
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-stone-100 bg-stone-50/60 px-6 py-3.5">
          <button type="submit" disabled={saving} className="fi-btn-primary">
            <Save className="h-4 w-4" />
            {saving ? 'Saving Settings...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
};
