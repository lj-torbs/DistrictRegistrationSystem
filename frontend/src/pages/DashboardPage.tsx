import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Banknote,
  BookOpen,
  Building2,
  ClipboardCheck,
  MapPin,
  RefreshCw,
  SlidersHorizontal,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { api } from '../api/client';
import type {
  AgeChartResponse,
  AnalyticsOverview,
  ZoneChartResponse,
} from '../types';
import { DELEGATE_ROLES } from '../types';
import { CustomSelect } from '../components/ui/CustomSelect';
import { Spinner } from '../components/ui/Spinner';
import { useToast } from '../context/ToastContext';
import { formatCurrency, formatRoleLabel } from '../utils/format';

const ZONE_PALETTE = [
  {
    color: '#2563eb',
    bg: 'bg-blue-50',
    border: 'border-blue-200/80',
    text: 'text-blue-700',
    accent: 'bg-blue-600',
  },
  {
    color: '#059669',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200/80',
    text: 'text-emerald-700',
    accent: 'bg-emerald-600',
  },
  {
    color: '#d97706',
    bg: 'bg-amber-50',
    border: 'border-amber-200/80',
    text: 'text-amber-700',
    accent: 'bg-amber-500',
  },
  {
    color: '#e11d48',
    bg: 'bg-rose-50',
    border: 'border-rose-200/80',
    text: 'text-rose-700',
    accent: 'bg-rose-600',
  },
  {
    color: '#7c3aed',
    bg: 'bg-violet-50',
    border: 'border-violet-200/80',
    text: 'text-violet-700',
    accent: 'bg-violet-600',
  },
];

export const DashboardPage: React.FC = () => {
  const toast = useToast();
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [zoneChart, setZoneChart] = useState<ZoneChartResponse | null>(null);
  const [ageChart, setAgeChart] = useState<AgeChartResponse | null>(null);
  const [roleFilter, setRoleFilter] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [loadingZoneChart, setLoadingZoneChart] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, zc, ac] = await Promise.all([
        api.analytics.overview(),
        api.analytics.zoneChart(roleFilter || undefined),
        api.analytics.ageChart(),
      ]);
      setOverview(ov);
      setZoneChart(zc);
      setAgeChart(ac);
    } catch {
      toast.error('Failed to load dashboard analytics');
    } finally {
      setLoading(false);
    }
  }, [roleFilter, toast]);

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRoleFilterChange = async (nextRole: string) => {
    setRoleFilter(nextRole);
    setLoadingZoneChart(true);
    try {
      const zc = await api.analytics.zoneChart(nextRole || undefined);
      setZoneChart(zc);
    } catch {
      toast.error('Failed to filter zone chart');
    } finally {
      setLoadingZoneChart(false);
    }
  };

  if (loading && !overview) {
    return <Spinner label="Loading registration analytics..." />;
  }

  const zonePieData = (zoneChart?.items || []).map((item, idx) => ({
    name: item.zone_name,
    value: item.count,
    color: ZONE_PALETTE[idx % ZONE_PALETTE.length].color,
  }));

  const ageLineData = (ageChart?.items || []).map((item) => ({
    age: String(item.age),
    count: item.count,
  }));

  const totalPastorsCombined =
    (overview?.total_pastors ?? 0) + (overview?.pending_pastors ?? 0);
  const preRegFee = overview?.settings?.pre_reg_fee ?? 720;
  const onsiteFee = overview?.settings?.onsite_fee ?? 750;
  const eventName = overview?.settings?.event_name || 'SIDLAK 2026';
  const eventTagline =
    overview?.settings?.event_tagline || "Radiating Christ's Light in Every Season";
  const churchesPaidPct =
    overview && overview.total_churches > 0
      ? Math.round((overview.churches_paid_count / overview.total_churches) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Convention Hero Header */}
      <div className="overflow-hidden rounded-2xl border border-amber-300/80 bg-white shadow-lg shadow-amber-900/10">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="relative flex flex-col justify-between gap-4 bg-gradient-to-br from-[#5a3006] via-[#87490b] to-[#b86910] px-6 py-6 text-white sm:px-8 lg:col-span-7">
            <div>
              <span className="inline-flex items-center rounded-full bg-white/15 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-100 ring-1 ring-white/25">
                NEMD Youth Convention
              </span>
              <h1 className="mt-2 font-display text-2xl font-extrabold tracking-wide text-white drop-shadow sm:text-3xl">
                {eventName} Dashboard
              </h1>
              <p className="mt-1 text-sm italic text-amber-100/95">
                {eventTagline} — Live registration overview &amp; district stats
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={loadAll}
                disabled={loading}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/30 bg-white/15 px-4 py-2 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/25 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <Link
                to="/delegates/create"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-bold text-[#7a440b] shadow-md transition hover:bg-amber-50"
              >
                <UserPlus className="h-4 w-4 text-amber-600" />
                Register Delegate
              </Link>
              <Link
                to="/churches"
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/30 bg-white/10 px-3.5 py-2 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <Building2 className="h-4 w-4" />
                Church Checklist
              </Link>
              <Link
                to="/expenses"
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/30 bg-white/10 px-3.5 py-2 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <Wallet className="h-4 w-4" />
                Cash Flow &amp; Expenses
              </Link>
            </div>
          </div>

          <div className="relative hidden min-h-[168px] lg:col-span-5 lg:block">
            <img
              src="/sidlak-2026-banner.jpg"
              alt="SIDLAK 2026 — Radiating Christ's Light in Every Season"
              className="h-full w-full object-cover object-center"
            />
          </div>
        </div>
      </div>

      {/* Top KPI Grid (6 clean editorial metrics) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* 1. Combined Total Delegates (On-Site + Pre-Reg) */}
        <Link
          to="/delegates"
          className="fi-card p-5 transition hover:border-amber-300 hover:shadow-card-hover"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Total Delegates (Incl. Pre-Reg)
            </span>
            <Users className="h-4 w-4 text-amber-700/70" />
          </div>
          <p className="mt-3 text-3xl font-extrabold tracking-tight tabular-nums text-stone-900">
            {overview?.combined_total_delegates ?? 0}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {overview?.total_delegates ?? 0} confirmed
            {(overview?.pending_pre_registrations ?? 0) > 0 && (
              <span className="font-semibold text-amber-700">
                {' '}
                · {overview?.pending_pre_registrations} pending pre-reg
              </span>
            )}
          </p>
        </Link>

        {/* 2. Pastors Joined */}
        <Link
          to="/delegates?role=pastor"
          className="fi-card p-5 transition hover:border-amber-300 hover:shadow-card-hover"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Pastors Joined
            </span>
            <BookOpen className="h-4 w-4 text-amber-700/70" />
          </div>
          <p className="mt-3 text-3xl font-extrabold tracking-tight tabular-nums text-stone-900">
            {totalPastorsCombined}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {overview?.total_pastors ?? 0} confirmed
            {(overview?.pending_pastors ?? 0) > 0 && (
              <span className="font-semibold text-amber-700">
                {' '}
                · {overview?.pending_pastors} pending pre-reg
              </span>
            )}
          </p>
        </Link>

        {/* 3. Total Registration Amount */}
        <div className="fi-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Total Registration Amount
            </span>
            <Banknote className="h-4 w-4 text-amber-700/70" />
          </div>
          <p className="mt-3 text-3xl font-extrabold tracking-tight tabular-nums text-stone-900">
            {formatCurrency(overview?.registration_amount_total ?? 0)}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            Confirmed: {formatCurrency(overview?.confirmed_amount_total ?? 0)}
          </p>
        </div>

        {/* 4. Church Contribution Checklist */}
        <Link
          to="/churches"
          className="fi-card p-5 transition hover:border-amber-300 hover:shadow-card-hover"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Church Contributions Paid
            </span>
            <Building2 className="h-4 w-4 text-amber-700/70" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <p className="text-3xl font-extrabold tracking-tight tabular-nums text-stone-900">
              {overview?.churches_paid_count ?? 0}
            </p>
            <span className="text-sm font-semibold text-stone-400 tabular-nums">
              / {overview?.total_churches ?? 0} ({churchesPaidPct}%)
            </span>
          </div>
          <p className="mt-1 text-xs text-stone-500">
            {formatCurrency(overview?.church_contributions_total ?? 0)} collected · Open checklist →
          </p>
        </Link>

        {/* 5. Pre-Registrations */}
        <Link
          to="/pre-registrations"
          className="fi-card p-5 transition hover:border-amber-300 hover:shadow-card-hover"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Pre-Registrations
            </span>
            <ClipboardCheck className="h-4 w-4 text-amber-700/70" />
          </div>
          <div className="mt-3 flex items-baseline gap-2.5">
            <p className="text-3xl font-extrabold tracking-tight tabular-nums text-stone-900">
              {overview?.total_pre_registrations ?? 0}
            </p>
            {(overview?.pending_pre_registrations ?? 0) > 0 && (
              <span className="text-xs font-semibold text-amber-700">
                {overview?.pending_pre_registrations} pending review
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-stone-500">
            {overview?.prereg_approved_count ?? 0} approved · Rate {formatCurrency(preRegFee)}
          </p>
        </Link>

        {/* 6. Pastor's Kids (PK) & Top Church */}
        <div className="fi-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Pastor&apos;s Kids (PK)
            </span>
            <UserCheck className="h-4 w-4 text-amber-700/70" />
          </div>
          <p className="mt-3 text-3xl font-extrabold tracking-tight tabular-nums text-stone-900">
            {overview?.total_pk ?? 0}
          </p>
          <p
            className="mt-1 truncate text-xs text-stone-500"
            title={overview?.top_church?.church_name || undefined}
          >
            {overview?.top_church
              ? `Top church: ${overview.top_church.church_name} (${overview.top_church.count})`
              : 'Registered PK delegates'}
          </p>
        </div>
      </div>

      {/* Registration Financial Summary */}
      {overview && (
        <div className="fi-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 px-6 py-4">
            <div>
              <h2 className="text-base font-bold text-stone-900">
                Registration Financial Summary
              </h2>
              <p className="text-xs text-stone-500">
                Current rates: Pre-Reg {formatCurrency(preRegFee)} · On-Site{' '}
                {formatCurrency(onsiteFee)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/expenses"
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/80 bg-amber-50/80 px-3 py-1.5 text-xs font-semibold text-[#7a440b] transition hover:bg-amber-100"
              >
                <Wallet className="h-3.5 w-3.5 text-amber-700" />
                Cash Flow &amp; Expenses
              </Link>
              <Link
                to="/settings"
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-900"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-amber-700" />
                Edit Fees
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 divide-y divide-stone-100 sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-5">
            <div className="px-5 py-4">
              <p className="text-xs font-medium text-stone-500">
                On-Site ({overview.onsite_delegates_count})
              </p>
              <p className="mt-1 text-lg font-bold tabular-nums text-stone-900">
                {formatCurrency(overview.onsite_amount_total)}
              </p>
              <p className="mt-0.5 text-[11px] text-stone-400">
                {formatCurrency(onsiteFee)} / delegate
              </p>
            </div>

            <div className="px-5 py-4">
              <p className="text-xs font-medium text-stone-500">
                Pre-Reg Approved ({overview.prereg_approved_count})
              </p>
              <p className="mt-1 text-lg font-bold tabular-nums text-stone-900">
                {formatCurrency(overview.prereg_approved_amount_total)}
              </p>
              <p className="mt-0.5 text-[11px] text-stone-400">
                {formatCurrency(preRegFee)} / delegate
              </p>
            </div>

            <div className="px-5 py-4">
              <p className="text-xs font-medium text-stone-500">
                Pre-Reg Pending ({overview.pending_pre_registrations})
              </p>
              <p className="mt-1 text-lg font-bold tabular-nums text-amber-800">
                {formatCurrency(overview.prereg_pending_amount_total)}
              </p>
              <p className="mt-0.5 text-[11px] text-stone-400">Awaiting approval</p>
            </div>

            <div className="px-5 py-4">
              <p className="text-xs font-medium text-stone-500">
                Church Contributions ({overview.churches_paid_count})
              </p>
              <p className="mt-1 text-lg font-bold tabular-nums text-stone-900">
                {formatCurrency(overview.church_contributions_total)}
              </p>
              <p className="mt-0.5 text-[11px] text-stone-400">
                {overview.churches_paid_count} of {overview.total_churches} paid
              </p>
            </div>

            <div className="bg-amber-50/50 px-5 py-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-900/75">
                Grand Total
              </p>
              <p className="mt-1 text-lg font-extrabold tabular-nums text-[#5a3208]">
                {formatCurrency(overview.grand_total_amount)}
              </p>
              <p className="mt-0.5 text-[11px] text-amber-900/60">
                Registrations + Contributions
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Zone Summary Cards + Detailed Zone Breakdown Table (Incl. Pre-Reg) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-stone-500">
              Delegates by Zone (Including Pre-Registered)
            </h2>
          </div>
          <Link
            to="/zones"
            className="text-xs font-semibold text-amber-700 hover:text-amber-800"
          >
            Manage Zones →
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(overview?.zones || []).map((z, idx) => {
            const theme = ZONE_PALETTE[idx % ZONE_PALETTE.length];
            const denom = overview?.combined_total_delegates || 0;
            const pct = denom > 0 ? Math.round((z.combined_total / denom) * 100) : 0;
            const totalPreReg = z.prereg_approved_count + z.prereg_pending_count;
            return (
              <Link
                key={z.zone_id}
                to={`/delegates?zone_id=${z.zone_id}`}
                className={`group relative overflow-hidden rounded-xl border ${theme.border} bg-white p-5 shadow-card transition hover:shadow-card-hover`}
              >
                <div className={`absolute inset-x-0 top-0 h-1 ${theme.accent}`} />
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className={`rounded-lg p-1.5 ${theme.bg} ${theme.text}`}>
                      <MapPin className="h-4 w-4" />
                    </span>
                    <span className="text-sm font-bold text-stone-800">{z.zone_name}</span>
                  </div>
                  <span className={`text-xs font-semibold tabular-nums ${theme.text}`}>
                    {pct}%
                  </span>
                </div>
                <div className="mt-4 flex items-baseline justify-between">
                  <span className="text-3xl font-extrabold tabular-nums text-stone-900">
                    {z.combined_total}
                  </span>
                  <span className="text-xs font-medium text-stone-400 group-hover:text-stone-600">
                    {z.pastors_count} pastor{z.pastors_count === 1 ? '' : 's'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-stone-500 tabular-nums">
                  {z.onsite_count} on-site · {totalPreReg} pre-reg
                </p>
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
                  <div
                    className={`h-full rounded-full ${theme.accent} transition-all duration-500`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </Link>
            );
          })}
        </div>

        {/* Clean Minimal Zone Breakdown Table */}
        {overview && overview.zones.length > 0 && (
          <div className="fi-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-stone-200/80 text-left text-sm">
                <thead className="bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                  <tr>
                    <th className="px-5 py-3">Zone</th>
                    <th className="px-4 py-3 text-right">On-Site</th>
                    <th className="px-4 py-3 text-right">Pre-Reg (Approved)</th>
                    <th className="px-4 py-3 text-right">Pre-Reg (Pending)</th>
                    <th className="px-4 py-3 text-right">Combined Total</th>
                    <th className="px-4 py-3 text-right">Pastors</th>
                    <th className="px-5 py-3 text-right">Total Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 bg-white">
                  {overview.zones.map((z) => (
                    <tr key={z.zone_id} className="transition hover:bg-amber-50/30">
                      <td className="px-5 py-3 font-semibold text-stone-900">
                        <Link
                          to={`/delegates?zone_id=${z.zone_id}`}
                          className="hover:text-amber-700"
                        >
                          {z.zone_name}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-stone-700">
                        {z.onsite_count}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-stone-700">
                        {z.prereg_approved_count}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-stone-500">
                        {z.prereg_pending_count}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-stone-900">
                        {z.combined_total}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-stone-700">
                        {z.pastors_count}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold tabular-nums text-stone-900">
                        {formatCurrency(z.total_amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-stone-200 bg-stone-50/80 font-bold text-stone-900">
                  <tr>
                    <td className="px-5 py-3">District Total</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {overview.onsite_delegates_count}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {overview.prereg_approved_count}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-amber-800">
                      {overview.pending_pre_registrations}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {overview.combined_total_delegates}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {totalPastorsCombined}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-[#5a3208]">
                      {formatCurrency(overview.registration_amount_total)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="fi-card flex flex-col p-6 lg:col-span-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-stone-900">Zone Distribution</h3>
              <p className="text-xs text-stone-500">
                Filter confirmed delegate counts across zones by role
              </p>
            </div>
            <div className="w-40">
              <CustomSelect
                size="sm"
                value={roleFilter}
                onChange={handleRoleFilterChange}
                options={[
                  { value: '', label: 'All Roles' },
                  ...DELEGATE_ROLES.map((r) => ({ value: r.value, label: r.label })),
                ]}
                ariaLabel="Filter zone chart by role"
              />
            </div>
          </div>

          {loadingZoneChart ? (
            <Spinner className="py-16" />
          ) : (zoneChart?.total ?? 0) === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center py-16 text-center text-sm text-stone-400">
              No delegates found for this role filter.
            </div>
          ) : (
            <>
              <div className="relative h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={zonePieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={62}
                      outerRadius={92}
                      paddingAngle={3}
                      strokeWidth={2}
                      stroke="#ffffff"
                    >
                      {zonePieData.map((entry, idx) => (
                        <Cell key={`cell-${idx}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        borderRadius: '10px',
                        border: '1px solid #e7e5e4',
                        boxShadow: '0 4px 12px rgb(15 23 42 / 0.08)',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-3xl font-extrabold tabular-nums text-stone-900">
                    {zoneChart?.total ?? 0}
                  </span>
                  <span className="text-[11px] font-medium text-stone-500">
                    {roleFilter
                      ? DELEGATE_ROLES.find((r) => r.value === roleFilter)?.label || roleFilter
                      : 'Confirmed'}
                  </span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-stone-100 pt-4">
                {zonePieData.map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between rounded-lg bg-stone-50 px-3 py-2 text-xs"
                  >
                    <span className="flex items-center gap-2 font-medium text-stone-700">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.name}
                    </span>
                    <span className="font-bold tabular-nums text-stone-900">{item.value}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="fi-card flex flex-col p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-stone-900">Delegates by Age</h3>
              <p className="text-xs text-stone-500">
                Age distribution profile across all confirmed delegates
              </p>
            </div>
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/20">
              {ageLineData.length} Age Points
            </span>
          </div>

          {ageLineData.length === 0 ? (
            <div className="flex flex-1 items-center justify-center py-16 text-sm text-stone-400">
              No age distribution data available yet.
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={ageLineData}
                  margin={{ top: 10, right: 16, left: -12, bottom: 16 }}
                >
                  <defs>
                    <linearGradient id="amberAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" vertical={false} />
                  <XAxis
                    dataKey="age"
                    tick={{ fontSize: 12, fill: '#78716c' }}
                    tickLine={false}
                    axisLine={{ stroke: '#d6d3d1' }}
                    label={{
                      value: 'Age (years)',
                      position: 'insideBottomRight',
                      offset: -2,
                      style: { fontSize: 11, fill: '#a8a29e' },
                    }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: '#78716c' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    formatter={(value: number) => [`${value} delegate(s)`, 'Count']}
                    labelFormatter={(label) => `Age ${label}`}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #e7e5e4',
                      boxShadow: '0 4px 12px rgb(15 23 42 / 0.08)',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="count"
                    stroke="#d97706"
                    strokeWidth={2.5}
                    fill="url(#amberAreaGrad)"
                    activeDot={{ r: 5, fill: '#d97706', stroke: '#fff', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Category & Role Breakdown Strip — Clean Minimal Progress Rows */}
      {overview && (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="fi-card p-6">
            <div className="flex items-baseline justify-between border-b border-stone-100 pb-3">
              <h3 className="text-sm font-bold text-stone-900">Age Category Breakdown</h3>
              <span className="text-xs text-stone-400 tabular-nums">
                {overview.total_delegates} confirmed
              </span>
            </div>
            <div className="mt-4 space-y-3.5">
              {overview.age_categories.map((cat) => {
                const pct =
                  overview.total_delegates > 0
                    ? Math.round((cat.count / overview.total_delegates) * 100)
                    : 0;
                const rangeMap: Record<string, string> = {
                  Children: 'Under 12',
                  'Young Teens': '12 – 17',
                  'Young People': '18 – 30',
                  Adults: '31+',
                };
                return (
                  <div key={cat.category} className="space-y-1.5">
                    <div className="flex items-baseline justify-between text-sm">
                      <div className="flex items-baseline gap-2">
                        <span className="font-medium text-stone-800">{cat.category}</span>
                        {rangeMap[cat.category] && (
                          <span className="text-xs text-stone-400">
                            {rangeMap[cat.category]}
                          </span>
                        )}
                      </div>
                      <div className="flex items-baseline gap-2 tabular-nums">
                        <span className="font-semibold text-stone-900">{cat.count}</span>
                        <span className="w-8 text-right text-xs text-stone-400">
                          {pct}%
                        </span>
                      </div>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
                      <div
                        className="h-full rounded-full bg-amber-600/85 transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="fi-card p-6">
            <div className="flex items-baseline justify-between border-b border-stone-100 pb-3">
              <h3 className="text-sm font-bold text-stone-900">Role Breakdown</h3>
              <span className="text-xs text-stone-400 tabular-nums">
                {overview.total_delegates} confirmed
              </span>
            </div>
            <div className="mt-4 space-y-3.5">
              {overview.roles.map((r) => {
                const pct =
                  overview.total_delegates > 0
                    ? Math.round((r.count / overview.total_delegates) * 100)
                    : 0;
                return (
                  <div key={r.role} className="space-y-1.5">
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="font-medium text-stone-800">
                        {formatRoleLabel(r.role)}
                      </span>
                      <div className="flex items-baseline gap-2 tabular-nums">
                        <span className="font-semibold text-stone-900">{r.count}</span>
                        <span className="w-8 text-right text-xs text-stone-400">
                          {pct}%
                        </span>
                      </div>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
                      <div
                        className="h-full rounded-full bg-[#8f500d]/85 transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
