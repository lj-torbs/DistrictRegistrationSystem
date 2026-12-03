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
  Award,
  Building2,
  ClipboardCheck,
  MapPin,
  RefreshCw,
  UserCheck,
  UserPlus,
  Users,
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
import { formatRoleLabel } from '../utils/format';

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

  return (
    <div className="space-y-6">
      {/* SIDLAK 2026 Convention Hero Header */}
      <div className="overflow-hidden rounded-2xl border border-amber-300/80 bg-white shadow-lg shadow-amber-900/10">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Left: Clean Brand & Actions */}
          <div className="relative flex flex-col justify-between gap-4 bg-gradient-to-br from-[#5a3006] via-[#87490b] to-[#b86910] px-6 py-6 text-white sm:px-8 lg:col-span-7">
            <div>
              <span className="inline-flex items-center rounded-full bg-white/15 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-100 ring-1 ring-white/25">
                NEMD Youth Convention 2026
              </span>
              <h1 className="mt-2 font-display text-2xl font-extrabold tracking-wide text-white drop-shadow sm:text-3xl">
                SIDLAK 2026 Dashboard
              </h1>
              <p className="mt-1 text-sm italic text-amber-100/95">
                Radiating Christ&apos;s Light in Every Season — Live registration overview &amp; district stats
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
            </div>
          </div>

          {/* Right: Unobstructed Official SIDLAK 2026 Banner Artwork */}
          <div className="relative hidden min-h-[168px] lg:col-span-5 lg:block">
            <img
              src="/sidlak-2026-banner.jpg"
              alt="SIDLAK 2026 — Radiating Christ's Light in Every Season"
              className="h-full w-full object-cover object-center"
            />
          </div>
        </div>
      </div>

      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="fi-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Total Delegates
            </span>
            <Users className="h-4 w-4 text-amber-700/70" />
          </div>
          <p className="mt-3 text-3xl font-extrabold tracking-tight tabular-nums text-stone-900">
            {overview?.total_delegates ?? 0}
          </p>
          <p className="mt-1 text-xs text-stone-500">Confirmed attendees</p>
        </div>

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
                {overview?.pending_pre_registrations} pending
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-stone-500">Online &amp; CSV submissions</p>
        </Link>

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
          <p className="mt-1 text-xs text-stone-500">Registered PK delegates</p>
        </div>

        <div className="fi-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Total Churches
            </span>
            <Building2 className="h-4 w-4 text-amber-700/70" />
          </div>
          <p className="mt-3 text-3xl font-extrabold tracking-tight tabular-nums text-stone-900">
            {overview?.total_churches ?? 0}
          </p>
          <p className="mt-1 text-xs text-stone-500">Across NEMD circuits</p>
        </div>

        <div className="fi-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Top Church
            </span>
            <Award className="h-4 w-4 text-amber-700/70" />
          </div>
          {overview?.top_church ? (
            <>
              <p
                className="mt-3 truncate text-base font-bold text-stone-900"
                title={overview.top_church.church_name}
              >
                {overview.top_church.church_name}
              </p>
              <p className="mt-1 text-xs font-semibold text-amber-700">
                {overview.top_church.count} delegate
                {overview.top_church.count === 1 ? '' : 's'}
              </p>
            </>
          ) : (
            <p className="mt-3 text-sm text-stone-400">No delegates yet</p>
          )}
        </div>
      </div>

      {/* Zone Stat Cards (Zone 1-4 color coded) */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
            Delegates by Zone
          </h2>
          <Link
            to="/zones"
            className="text-xs font-semibold text-amber-600 hover:text-amber-700"
          >
            Manage Zones →
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(overview?.zones || []).map((z, idx) => {
            const theme = ZONE_PALETTE[idx % ZONE_PALETTE.length];
            const pct =
              overview && overview.total_delegates > 0
                ? Math.round((z.count / overview.total_delegates) * 100)
                : 0;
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
                    <span className="text-sm font-bold text-slate-800">{z.zone_name}</span>
                  </div>
                  <span className={`text-xs font-semibold ${theme.text}`}>{pct}%</span>
                </div>
                <div className="mt-4 flex items-baseline justify-between">
                  <span className="text-3xl font-extrabold text-slate-900">{z.count}</span>
                  <span className="text-xs font-medium text-slate-400 group-hover:text-slate-600">
                    View delegates →
                  </span>
                </div>
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${theme.accent} transition-all duration-500`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Delegates by Zone Doughnut Chart */}
        <div className="fi-card flex flex-col p-6 lg:col-span-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Zone Distribution
              </h3>
              <p className="text-xs text-slate-500">
                Filter delegate counts across zones by role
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
            <div className="flex flex-1 flex-col items-center justify-center py-16 text-center text-sm text-slate-400">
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
                        border: '1px solid #e2e8f0',
                        boxShadow: '0 4px 12px rgb(15 23 42 / 0.08)',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-3xl font-extrabold text-slate-900">
                    {zoneChart?.total ?? 0}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500">
                    {roleFilter
                      ? DELEGATE_ROLES.find((r) => r.value === roleFilter)?.label || roleFilter
                      : 'Total'}
                  </span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-4">
                {zonePieData.map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"
                  >
                    <span className="flex items-center gap-2 font-medium text-slate-700">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.name}
                    </span>
                    <span className="font-bold text-slate-900">{item.value}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Delegates by Age Area Chart */}
        <div className="fi-card flex flex-col p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">Delegates by Age</h3>
              <p className="text-xs text-slate-500">
                Age distribution profile across all registered delegates
              </p>
            </div>
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/20">
              {ageLineData.length} Age Points
            </span>
          </div>

          {ageLineData.length === 0 ? (
            <div className="flex flex-1 items-center justify-center py-16 text-sm text-slate-400">
              No age distribution data available yet.
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={ageLineData}
                  margin={{ top: 10, right: 16, left: -12, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="amberAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="age"
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={{ stroke: '#cbd5e1' }}
                    label={{
                      value: 'Age (years)',
                      position: 'insideBottomRight',
                      offset: -4,
                      style: { fontSize: 11, fill: '#94a3b8' },
                    }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    formatter={(value: number) => [`${value} delegate(s)`, 'Count']}
                    labelFormatter={(label) => `Age ${label}`}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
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
                {overview.total_delegates} total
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
                {overview.total_delegates} total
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
