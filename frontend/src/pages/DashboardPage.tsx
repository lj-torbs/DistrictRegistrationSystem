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
import { ArrowRight, Building2, RefreshCw, UserPlus, Wallet } from 'lucide-react';
import { api } from '../api/client';
import type { AgeChartResponse, AnalyticsOverview, ZoneChartResponse } from '../types';
import { Spinner } from '../components/ui/Spinner';
import { useToast } from '../context/ToastContext';
import { formatCurrency, formatRoleLabel } from '../utils/format';

const ZONE_COLORS = ['#2563eb', '#059669', '#d97706', '#e11d48', '#7c3aed'];

type BreakdownTab = 'zones' | 'age' | 'roles';

const AGE_RANGES: Record<string, string> = {
  Children: 'Under 12',
  'Young Teens': '12 – 17',
  'Young People': '18 – 30',
  Adults: '31+',
};

/** One labelled horizontal bar: the common shape for every breakdown. */
const BarRow: React.FC<{ label: string; hint?: string; count: number; pct: number }> = ({
  label,
  hint,
  count,
  pct,
}) => (
  <li className="py-2.5">
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="font-medium text-stone-800">
        {label}
        {hint && <span className="ml-2 text-xs font-normal text-stone-500">{hint}</span>}
      </span>
      <span className="tabular-nums text-stone-900">
        <span className="font-semibold">{count}</span>
        <span className="ml-2 inline-block w-9 text-right text-xs text-stone-500">{pct}%</span>
      </span>
    </div>
    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-amber-100/70">
      <div
        className="h-full rounded-full bg-amber-600 transition-[width] duration-700"
        style={{ width: `${pct}%` }}
      />
    </div>
  </li>
);

export const DashboardPage: React.FC = () => {
  const toast = useToast();
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [zoneChart, setZoneChart] = useState<ZoneChartResponse | null>(null);
  const [ageChart, setAgeChart] = useState<AgeChartResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<BreakdownTab>('zones');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, zc, ac] = await Promise.all([
        api.analytics.overview(),
        api.analytics.zoneChart(undefined),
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
  }, [toast]);

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading && !overview) {
    return <Spinner label="Loading registration analytics..." />;
  }

  const o = overview;
  const eventName = o?.settings?.event_name || 'SIDLAK 2026';
  const tagline = o?.settings?.event_tagline || "Radiating Christ's Light in Every Season";
  const preRegFee = o?.settings?.pre_reg_fee ?? 720;
  const onsiteFee = o?.settings?.onsite_fee ?? 750;
  const pastors = (o?.total_pastors ?? 0) + (o?.pending_pastors ?? 0);
  const churchesPaid = o?.churches_paid_count ?? 0;
  const churchesTotal = o?.total_churches ?? 0;
  const churchesUnpaid = Math.max(churchesTotal - churchesPaid, 0);
  const churchPct = churchesTotal > 0 ? Math.round((churchesPaid / churchesTotal) * 100) : 0;
  const pendingPre = o?.pending_pre_registrations ?? 0;
  const maxZone = Math.max(1, ...(o?.zones ?? []).map((z) => z.combined_total));
  const confirmed = o?.total_delegates ?? 0;

  const zonePie = (zoneChart?.items || []).map((item, idx) => ({
    name: item.zone_name,
    value: item.count,
    color: ZONE_COLORS[idx % ZONE_COLORS.length],
  }));
  const ageLine = (ageChart?.items || []).map((i) => ({ age: String(i.age), count: i.count }));

  const attention: { to: string; label: string; detail: string }[] = [];
  if (pendingPre > 0) {
    attention.push({
      to: '/pre-registrations',
      label: `${pendingPre} pre-registration${pendingPre === 1 ? '' : 's'} to review`,
      detail: `${formatCurrency(o?.prereg_pending_amount_total ?? 0)} awaiting approval`,
    });
  }
  if (churchesUnpaid > 0) {
    attention.push({
      to: '/churches',
      label: `${churchesUnpaid} churches have not paid`,
      detail: 'Record contributions in the checklist',
    });
  }

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-wide text-amber-950 sm:text-3xl">
            {eventName}
          </h1>
          <p className="mt-1 text-sm text-stone-600">{tagline}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={loadAll} disabled={loading} className="fi-btn-secondary">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <Link to="/expenses" className="fi-btn-secondary">
            <Wallet className="h-4 w-4" />
            Cash flow
          </Link>
          <Link to="/delegates/create" className="fi-btn-primary">
            <UserPlus className="h-4 w-4" />
            Register delegate
          </Link>
        </div>
      </header>

      {/* 1. Headline: the two numbers staff check first, with what makes up the money */}
      <section aria-label="Registration totals" className="grid gap-8 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <div className="grid gap-6 sm:grid-cols-2">
            <Link to="/delegates" className="group block">
              <p className="text-sm font-medium text-stone-600">Delegates, including pre-registration</p>
              <p className="mt-1 font-display text-5xl font-bold tabular-nums text-amber-950 sm:text-6xl">
                {o?.combined_total_delegates ?? 0}
              </p>
              <p className="mt-1 text-sm text-stone-600">
                {confirmed} confirmed · {pastors} pastors · {o?.total_pk ?? 0} pastor&apos;s kids
              </p>
            </Link>
            <div>
              <p className="text-sm font-medium text-stone-600">Total collected</p>
              <p className="mt-1 font-display text-4xl font-bold tabular-nums text-amber-950 sm:text-5xl">
                {formatCurrency(o?.grand_total_amount ?? 0)}
              </p>
              <p className="mt-1 text-sm text-stone-600">Registrations plus church contributions</p>
            </div>
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-amber-200/60 pt-4 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-stone-600">On-site ({o?.onsite_delegates_count ?? 0})</dt>
              <dd className="font-semibold tabular-nums text-stone-900">
                {formatCurrency(o?.onsite_amount_total ?? 0)}
              </dd>
              <dd className="text-xs text-stone-500">{formatCurrency(onsiteFee)} each</dd>
            </div>
            <div>
              <dt className="text-stone-600">Pre-reg approved ({o?.prereg_approved_count ?? 0})</dt>
              <dd className="font-semibold tabular-nums text-stone-900">
                {formatCurrency(o?.prereg_approved_amount_total ?? 0)}
              </dd>
              <dd className="text-xs text-stone-500">{formatCurrency(preRegFee)} each</dd>
            </div>
            <div>
              <dt className="text-stone-600">Pre-reg pending</dt>
              <dd className="font-semibold tabular-nums text-stone-900">
                {formatCurrency(o?.prereg_pending_amount_total ?? 0)}
              </dd>
              <dd className="text-xs text-stone-500">Not counted until approved</dd>
            </div>
            <div>
              <dt className="text-stone-600">Church contributions</dt>
              <dd className="font-semibold tabular-nums text-stone-900">
                {formatCurrency(o?.church_contributions_total ?? 0)}
              </dd>
              <dd className="text-xs text-stone-500">
                {churchesPaid} of {churchesTotal} churches
              </dd>
            </div>
          </dl>
        </div>

        {/* 2. What needs a decision today */}
        <aside className="lg:col-span-4">
          <h2 className="text-sm font-semibold text-stone-700">Needs attention</h2>
          {attention.length === 0 ? (
            <p className="mt-3 text-sm text-stone-600">
              Nothing waiting. Pre-registrations are reviewed and every church has paid.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-amber-200/60">
              {attention.map((a) => (
                <li key={a.to}>
                  <Link
                    to={a.to}
                    className="flex items-center justify-between gap-3 py-3 transition hover:text-amber-800"
                  >
                    <span>
                      <span className="block text-sm font-semibold text-stone-900">{a.label}</span>
                      <span className="block text-xs text-stone-600">{a.detail}</span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-amber-700" />
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-5">
            <div className="flex items-baseline justify-between text-sm">
              <span className="flex items-center gap-2 font-semibold text-stone-700">
                <Building2 className="h-4 w-4 text-amber-700" />
                Church contributions
              </span>
              <span className="tabular-nums text-stone-700">
                {churchesPaid} / {churchesTotal}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-amber-100/70">
              <div
                className="h-full rounded-full bg-amber-600 transition-[width] duration-700"
                style={{ width: `${churchPct}%` }}
              />
            </div>
          </div>
        </aside>
      </section>

      {/* 3. Where delegates come from, ranked by zone */}
      {o && o.zones.length > 0 && (
        <section aria-label="Delegates by zone">
          <div className="flex items-baseline justify-between">
            <h2 className="text-base font-bold text-stone-900">Delegates by zone</h2>
            <Link to="/zones" className="text-sm font-semibold text-amber-800 hover:underline">
              Manage zones
            </Link>
          </div>
          <div className="mt-2 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="text-xs text-stone-600">
                <tr className="border-b border-amber-200/60">
                  <th className="py-2 pr-4 font-semibold">Zone</th>
                  <th className="w-1/3 py-2 pr-4 font-semibold">Share of delegates</th>
                  <th className="py-2 pr-4 text-right font-semibold">On-site</th>
                  <th className="py-2 pr-4 text-right font-semibold">Pre-reg</th>
                  <th className="py-2 pr-4 text-right font-semibold">Pending</th>
                  <th className="py-2 pr-4 text-right font-semibold">Pastors</th>
                  <th className="py-2 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-200/40">
                {o.zones.map((z, idx) => (
                  <tr key={z.zone_id}>
                    <td className="py-3 pr-4 font-semibold text-stone-900">{z.zone_name}</td>
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-3">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-amber-100/70">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${(z.combined_total / maxZone) * 100}%`,
                              backgroundColor: ZONE_COLORS[idx % ZONE_COLORS.length],
                            }}
                          />
                        </div>
                        <span className="w-8 text-right font-semibold tabular-nums text-stone-900">
                          {z.combined_total}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-right tabular-nums">{z.onsite_count}</td>
                    <td className="py-3 pr-4 text-right tabular-nums">{z.prereg_approved_count}</td>
                    <td className="py-3 pr-4 text-right tabular-nums text-stone-600">
                      {z.prereg_pending_count}
                    </td>
                    <td className="py-3 pr-4 text-right tabular-nums">{z.pastors_count}</td>
                    <td className="py-3 text-right font-semibold tabular-nums text-stone-900">
                      {formatCurrency(z.total_amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 4. Profile of the delegates: one panel, three views, instead of four stacked cards */}
      <section aria-label="Delegate profile">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-stone-900">Delegate profile</h2>
          <div
            role="tablist"
            aria-label="Profile view"
            className="inline-flex rounded-full bg-amber-100/70 p-1 text-sm font-semibold"
          >
            {(
              [
                ['zones', 'Zone mix'],
                ['age', 'Age'],
                ['roles', 'Roles'],
              ] as [BreakdownTab, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`rounded-full px-4 py-1.5 transition ${
                  tab === key
                    ? 'bg-white text-amber-950 shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div
          key={tab}
          className="mt-4 min-h-[18rem]"
          style={{ animation: 'fade-in 0.4s var(--ease-out) both' }}
        >
          {tab === 'zones' &&
            (zonePie.length === 0 || (zoneChart?.total ?? 0) === 0 ? (
              <p className="py-12 text-sm text-stone-600">No delegates registered yet.</p>
            ) : (
              <div className="grid items-center gap-8 md:grid-cols-2">
                <div className="relative mx-auto h-64 w-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={zonePie}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={72}
                        outerRadius={108}
                        paddingAngle={3}
                        stroke="none"
                      >
                        {zonePie.map((e) => (
                          <Cell key={e.name} fill={e.color} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="font-display text-3xl font-bold tabular-nums text-amber-950">
                      {zoneChart?.total ?? 0}
                    </span>
                    <span className="text-xs text-stone-600">confirmed</span>
                  </div>
                </div>
                <ul className="divide-y divide-amber-200/40">
                  {zonePie.map((z) => (
                    <li key={z.name} className="flex items-center justify-between py-2.5 text-sm">
                      <span className="flex items-center gap-2.5 font-medium text-stone-800">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: z.color }}
                        />
                        {z.name}
                      </span>
                      <span className="font-semibold tabular-nums text-stone-900">{z.value}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}

          {tab === 'age' && (
            <div className="grid gap-8 md:grid-cols-5">
              <div className="text-stone-400 md:col-span-3">
                {ageLine.length === 0 ? (
                  <p className="py-12 text-sm text-stone-600">No age data yet.</p>
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={ageLine} margin={{ top: 8, right: 8, left: -18, bottom: 4 }}>
                        <defs>
                          <linearGradient id="ageFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#d97706" stopOpacity={0.35} />
                            <stop offset="95%" stopColor="#d97706" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid stroke="currentColor" strokeOpacity={0.25} vertical={false} />
                        <XAxis
                          dataKey="age"
                          tick={{ fontSize: 12, fill: 'currentColor' }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 12, fill: 'currentColor' }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip />
                        <Area
                          type="monotone"
                          dataKey="count"
                          stroke="#d97706"
                          strokeWidth={2}
                          fill="url(#ageFill)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
              <ul className="divide-y divide-amber-200/40 md:col-span-2">
                {(o?.age_categories ?? []).map((c) => (
                  <BarRow
                    key={c.category}
                    label={c.category}
                    hint={AGE_RANGES[c.category]}
                    count={c.count}
                    pct={confirmed > 0 ? Math.round((c.count / confirmed) * 100) : 0}
                  />
                ))}
              </ul>
            </div>
          )}

          {tab === 'roles' && (
            <ul className="max-w-xl divide-y divide-amber-200/40">
              {(o?.roles ?? [])
                .filter((r) => r.count > 0)
                .map((r) => (
                  <BarRow
                    key={r.role}
                    label={formatRoleLabel(r.role)}
                    count={r.count}
                    pct={confirmed > 0 ? Math.round((r.count / confirmed) * 100) : 0}
                  />
                ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
};
