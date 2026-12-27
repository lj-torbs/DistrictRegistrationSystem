import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowRight, RefreshCw, UserPlus, Wallet } from "lucide-react";
import { api } from "../api/client";
import type { AgeChartResponse, AnalyticsOverview } from "../types";
import { Spinner } from "../components/ui/Spinner";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { formatCurrency, formatRoleLabel } from "../utils/format";

/** Warm categorical set: bronze, gold, terracotta, olive, plum. */
const ZONE_COLORS = ["#8f4e0c", "#e59e1c", "#b4472f", "#6b7a3a", "#7a5c8f"];

/** Ordered ramp for segmented bars; fg keeps the label readable on each fill. */
const RAMP = [
  { bg: "#8f4e0c", fg: "#ffffff" },
  { bg: "#c97a12", fg: "#2d1b0a" },
  { bg: "#e59e1c", fg: "#2d1b0a" },
  { bg: "#f2c66d", fg: "#2d1b0a" },
];

const AGE_RANGES: Record<string, string> = {
  Children: "Under 12",
  "Young Teens": "12 – 17",
  "Young People": "18 – 30",
  Adults: "31+",
};

const Panel: React.FC<{
  title: string;
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}> = ({ title, aside, className = "", children }) => (
  <section aria-label={title} className={`fi-panel flex flex-col ${className}`}>
    <header className="flex items-center justify-between gap-3 border-b border-amber-200/50 px-4 py-2.5">
      <h2 className="text-[13px] font-semibold text-stone-800">{title}</h2>
      {aside}
    </header>
    <div className="flex-1 p-4">{children}</div>
  </section>
);

/** Proportional segments in one bar; labels only where a segment is wide enough to hold one. */
const SegmentBar: React.FC<{
  segments: { label: string; value: number; bg: string; fg: string }[];
}> = ({ segments }) => {
  const total = segments.reduce((n, x) => n + x.value, 0);
  if (total <= 0)
    return <div className="h-8 rounded-md bg-amber-100/60" aria-hidden />;
  return (
    <div
      className="flex h-8 gap-0.5 overflow-hidden rounded-md"
      role="img"
      aria-label="Breakdown"
    >
      {segments
        .filter((x) => x.value > 0)
        .map((x) => {
          const pct = Math.round((x.value / total) * 100);
          return (
            <div
              key={x.label}
              title={`${x.label}: ${pct}%`}
              className="flex items-center justify-center text-xs font-semibold tabular-nums"
              style={{
                flexGrow: x.value,
                flexBasis: 0,
                backgroundColor: x.bg,
                color: x.fg,
              }}
            >
              {pct >= 9 ? `${pct}%` : ""}
            </div>
          );
        })}
    </div>
  );
};

const Pill: React.FC<{ tone: "amber" | "rose"; children: React.ReactNode }> = ({
  tone,
  children,
}) => (
  <span
    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
      tone === "rose"
        ? "bg-rose-100 text-rose-800"
        : "bg-amber-100 text-amber-900"
    }`}
  >
    {children}
  </span>
);

export const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const canViewFinance = Boolean(
    user?.is_admin || user?.can_view_finance !== false,
  );
  const toast = useToast();
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [ageChart, setAgeChart] = useState<AgeChartResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, ac] = await Promise.all([
        api.analytics.overview(),
        api.analytics.ageChart(),
      ]);
      setOverview(ov);
      setAgeChart(ac);
    } catch {
      toast.error("Failed to load dashboard analytics");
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
  const eventName = o?.settings?.event_name || "SIDLAK 2026";
  const tagline =
    o?.settings?.event_tagline || "Radiating Christ's Light in Every Season";
  const preRegFee = o?.settings?.pre_reg_fee ?? 720;
  const onsiteFee = o?.settings?.onsite_fee ?? 750;
  const pastors = (o?.total_pastors ?? 0) + (o?.pending_pastors ?? 0);
  const churchesPaid = o?.churches_paid_count ?? 0;
  const churchesTotal = o?.total_churches ?? 0;
  const churchesUnpaid = Math.max(churchesTotal - churchesPaid, 0);
  const churchPct =
    churchesTotal > 0 ? Math.round((churchesPaid / churchesTotal) * 100) : 0;
  const pendingPre = o?.pending_pre_registrations ?? 0;
  const maxZone = Math.max(1, ...(o?.zones ?? []).map((z) => z.combined_total));
  const confirmed = o?.total_delegates ?? 0;

  const ageLine = (ageChart?.items || []).map((i) => ({
    age: String(i.age),
    count: i.count,
  }));
  const ageTotal = ageLine.reduce((n, x) => n + x.count, 0);
  const avgAge =
    ageTotal > 0
      ? ageLine.reduce((n, x) => n + Number(x.age) * x.count, 0) / ageTotal
      : 0;
  const peak = ageLine.reduce<{ age: string; count: number } | null>(
    (best, x) => (x.count > (best?.count ?? 0) ? x : best),
    null,
  );
  const tt = {
    contentStyle: {
      background: "rgb(var(--c-amber-50))",
      border: "1px solid rgb(var(--c-amber-200))",
      borderRadius: 8,
      fontSize: 12,
      color: "rgb(var(--c-stone-900))",
    },
    labelStyle: { color: "rgb(var(--c-stone-700))" },
  };

  const attention: {
    to: string;
    label: string;
    detail: string;
    tag: string;
    tone: "amber" | "rose";
  }[] = [];
  if (pendingPre > 0) {
    attention.push({
      to: "/pre-registrations",
      label: `${pendingPre} pre-registration${pendingPre === 1 ? "" : "s"} to review`,
      detail: canViewFinance
        ? `${formatCurrency(o?.prereg_pending_amount_total ?? 0)} awaiting approval`
        : "Pending verification",
      tag: "Review",
      tone: "amber",
    });
  }
  if (churchesUnpaid > 0) {
    attention.push({
      to: "/churches",
      label: `${churchesUnpaid} churches have not paid`,
      detail: "Record contributions in the checklist",
      tag: "Unpaid",
      tone: "rose",
    });
  }

  const sources = [
    {
      label: "On-site",
      value: o?.onsite_amount_total ?? 0,
      sub: `${o?.onsite_delegates_count ?? 0} delegates · ${formatCurrency(onsiteFee)} each`,
      ...RAMP[0],
    },
    {
      label: "Pre-reg approved",
      value: o?.prereg_approved_amount_total ?? 0,
      sub: `${o?.prereg_approved_count ?? 0} delegates · ${formatCurrency(preRegFee)} each`,
      ...RAMP[2],
    },
    {
      label: "Church contributions",
      value: o?.church_contributions_total ?? 0,
      sub: `${churchesPaid} of ${churchesTotal} churches`,
      bg: "#b4472f",
      fg: "#ffffff",
    },
    {
      label: "Additional funds",
      value: o?.other_funds_total ?? 0,
      sub: "Tithes, merch, love gifts & other",
      bg: "#6b7a3a",
      fg: "#ffffff",
    },
  ];

  return (
    <div className="space-y-4">
      {/* Header strip: identity, the figures staff check first, and the actions */}
      <section aria-label="Registration totals" className="fi-panel">
        <div className="flex flex-wrap items-center justify-between gap-4 p-5 pb-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-wide text-amber-950">
              {eventName}
            </h1>
            <p className="mt-0.5 text-sm text-stone-600">{tagline}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadAll}
              disabled={loading}
              className="fi-btn-secondary"
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
            {canViewFinance && (
              <Link to="/expenses" className="fi-btn-secondary">
                <Wallet className="h-4 w-4" />
                Cash flow
              </Link>
            )}
            <Link to="/delegates/create" className="fi-btn-primary">
              <UserPlus className="h-4 w-4" />
              Register delegate
            </Link>
          </div>
        </div>
        <dl
          className={`grid grid-cols-2 gap-x-4 gap-y-4 border-t border-amber-200/50 px-5 py-4 md:gap-x-0 ${
            canViewFinance ? "md:grid-cols-4" : "md:grid-cols-3"
          } md:divide-x md:divide-amber-200/60`}
        >
          <div className="md:px-5 md:first:pl-0 md:last:pr-0">
            <dt className="text-xs text-stone-600">
              Delegates, incl. pre-registration
            </dt>
            <dd className="font-display text-3xl font-bold tabular-nums text-amber-950">
              <Link to="/delegates" className="hover:underline">
                {o?.combined_total_delegates ?? 0}
              </Link>
            </dd>
            <dd className="text-xs text-stone-600">
              {confirmed} confirmed · {pastors} pastors · {o?.total_pk ?? 0} PK
            </dd>
            {o?.no_fee_count !== undefined && (
              <dd className="mt-2 flex gap-5">
                {[
                  { label: "With fee", value: confirmed - o.no_fee_count, to: "/delegates?has_fee=true" },
                  { label: "No fee", value: o.no_fee_count, to: "/delegates?has_fee=false" },
                ].map((f) => (
                  <Link key={f.label} to={f.to} className="group">
                    <span className="block font-display text-xl font-bold leading-tight tabular-nums text-amber-950 group-hover:underline">
                      {f.value}
                    </span>
                    <span className="block text-xs text-stone-600">{f.label}</span>
                  </Link>
                ))}
              </dd>
            )}
            <dd className="mt-0.5 text-xs text-stone-600">
              <span className="font-medium text-emerald-700">
                {o?.food_included_count ?? confirmed} with food
              </span>
              {(o?.food_excluded_count ?? 0) > 0 && (
                <> · <span className="font-medium text-amber-800">{o?.food_excluded_count} no food</span></>
              )}
            </dd>
          </div>
          {canViewFinance && (
            <div className="md:px-5 md:last:pr-0">
              <dt className="text-xs text-stone-600">Total collected</dt>
              <dd className="font-display text-3xl font-bold tabular-nums text-amber-950">
                {formatCurrency(o?.grand_total_amount ?? 0)}
              </dd>
              <dd className="text-xs text-stone-600">
                Registrations, churches &amp; funds
              </dd>
            </div>
          )}
          <div className="md:px-5 md:last:pr-0">
            <dt className="text-xs text-stone-600">Awaiting approval</dt>
            <dd className="font-display text-3xl font-bold tabular-nums text-amber-950">
              {pendingPre}
            </dd>
            <dd className="text-xs text-stone-600">
              {canViewFinance
                ? `${formatCurrency(o?.prereg_pending_amount_total ?? 0)} not yet counted`
                : "Pending verification"}
            </dd>
          </div>
          <div className="md:px-5 md:last:pr-0">
            <dt className="text-xs text-stone-600">Churches paid</dt>
            <dd className="font-display text-3xl font-bold tabular-nums text-amber-950">
              {churchesPaid}
              <span className="text-lg font-semibold text-stone-500">
                {" "}
                / {churchesTotal}
              </span>
            </dd>
            <dd className="text-xs text-stone-600">
              {churchPct}% of all churches
            </dd>
          </div>
        </dl>
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Zones, ranked */}
        <Panel
          title="Zones"
          aside={
            <Link
              to="/zones"
              className="text-xs font-semibold text-amber-800 hover:underline"
            >
              Manage
            </Link>
          }
        >
          {!o || o.zones.length === 0 ? (
            <p className="text-sm text-stone-600">No zones yet.</p>
          ) : (
            <ul className="divide-y divide-amber-200/50">
              {[...o.zones]
                .sort((a, b) => b.combined_total - a.combined_total)
                .map((z, idx) => {
                  const color = ZONE_COLORS[idx % ZONE_COLORS.length];
                  return (
                    <li key={z.zone_id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="flex items-center gap-2 text-sm font-semibold text-stone-900">
                          <span
                            className="h-2.5 w-2.5 rounded-sm"
                            style={{ backgroundColor: color }}
                          />
                          {z.zone_name}
                        </span>
                        <span className="font-display text-xl font-bold tabular-nums text-amber-950">
                          {z.combined_total}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-amber-100/70">
                        <div
                          className="h-full rounded-full transition-[width] duration-700"
                          style={{
                            width: `${(z.combined_total / maxZone) * 100}%`,
                            backgroundColor: color,
                          }}
                        />
                      </div>
                      <div className="mt-1.5 flex items-baseline justify-between gap-3 text-xs text-stone-600">
                        <span>
                          {z.onsite_count} on-site · {z.prereg_approved_count}{" "}
                          pre-reg
                          {z.prereg_pending_count > 0 &&
                            ` · ${z.prereg_pending_count} pending`}{" "}
                          · {z.pastors_count} pastors
                        </span>
                        {canViewFinance && (
                          <span className="shrink-0 font-semibold tabular-nums text-stone-800">
                            {formatCurrency(z.total_amount)}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
            </ul>
          )}
        </Panel>

        {/* Age profile */}
        <Panel
          title="Delegates by age"
          className={canViewFinance ? "" : "lg:col-span-2"}
          aside={
            ageTotal > 0 ? (
              <span className="text-xs text-stone-600">
                avg age {avgAge.toFixed(1)}
              </span>
            ) : undefined
          }
        >
          {ageLine.length === 0 ? (
            <p className="text-sm text-stone-600">No age data yet.</p>
          ) : (
            <div className="h-44 w-full text-stone-400">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={ageLine}
                  margin={{ top: 18, right: 14, left: -22, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="ageFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#c97a12" stopOpacity={0.4} />
                      <stop
                        offset="100%"
                        stopColor="#c97a12"
                        stopOpacity={0.02}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    stroke="currentColor"
                    strokeOpacity={0.2}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="age"
                    tick={{ fontSize: 11, fill: "currentColor" }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: "currentColor" }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip {...tt} />
                  <Area
                    type="monotone"
                    dataKey="count"
                    stroke="#c97a12"
                    strokeWidth={2}
                    fill="url(#ageFill)"
                  />
                  {peak && (
                    <ReferenceDot
                      x={peak.age}
                      y={peak.count}
                      r={4}
                      fill="#8f4e0c"
                      stroke="#fff"
                      strokeWidth={1.5}
                      label={{
                        value: `Age ${peak.age}: ${peak.count}`,
                        position: "top",
                        fontSize: 11,
                        fill: "currentColor",
                      }}
                    />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="mt-4 space-y-2">
            <SegmentBar
              segments={(o?.age_categories ?? []).map((c, i) => ({
                label: c.category,
                value: c.count,
                ...RAMP[i % RAMP.length],
              }))}
            />
            <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-stone-600">
              {(o?.age_categories ?? []).map((c, i) => (
                <li key={c.category} className="flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 shrink-0 rounded-sm"
                    style={{ backgroundColor: RAMP[i % RAMP.length].bg }}
                  />
                  <span className="truncate">
                    {c.category}{" "}
                    <span className="text-stone-500">
                      {AGE_RANGES[c.category]}
                    </span>
                  </span>
                  <span className="ml-auto font-semibold tabular-nums text-stone-800">
                    {c.count}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </Panel>

        {/* Money: where the total comes from */}
        {canViewFinance && (
          <Panel title="Collections">
            <SegmentBar
              segments={sources.map((x) => ({
                label: x.label,
                value: x.value,
                bg: x.bg,
                fg: x.fg,
              }))}
            />
            <ul className="mt-3 divide-y divide-amber-200/50">
              {sources.map((x) => (
                <li
                  key={x.label}
                  className="flex items-baseline justify-between gap-3 py-2.5"
                >
                  <span className="flex min-w-0 items-start gap-2">
                    <span
                      className="mt-1.5 h-2 w-2 shrink-0 rounded-sm"
                      style={{ backgroundColor: x.bg }}
                    />
                    <span>
                      <span className="block text-sm font-semibold text-stone-900">
                        {x.label}
                      </span>
                      <span className="block text-xs text-stone-600">
                        {x.sub}
                      </span>
                    </span>
                  </span>
                  <span className="font-semibold tabular-nums text-stone-900">
                    {formatCurrency(x.value)}
                  </span>
                </li>
              ))}
              <li className="flex items-baseline justify-between gap-3 py-2.5 text-stone-600">
                <span>
                  <span className="block text-sm font-semibold">
                    Pre-reg pending
                  </span>
                  <span className="block text-xs">
                    Not counted until approved
                  </span>
                </span>
                <span className="tabular-nums">
                  {formatCurrency(o?.prereg_pending_amount_total ?? 0)}
                </span>
              </li>
            </ul>
            <div className="mt-1 flex items-baseline justify-between border-t border-amber-200/70 pt-3">
              <span className="text-sm font-semibold text-stone-800">
                Total collected
              </span>
              <span className="font-display text-xl font-bold tabular-nums text-amber-950">
                {formatCurrency(o?.grand_total_amount ?? 0)}
              </span>
            </div>
          </Panel>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel
          title="Needs attention"
          aside={
            attention.length > 0 ? (
              <span className="text-xs text-stone-600">
                {attention.length} open
              </span>
            ) : undefined
          }
        >
          {attention.length === 0 ? (
            <p className="text-sm text-stone-600">
              Nothing waiting. Pre-registrations are reviewed and every church
              has paid.
            </p>
          ) : (
            <ul className="-my-1 divide-y divide-amber-200/50">
              {attention.map((a) => (
                <li key={a.to}>
                  <Link
                    to={a.to}
                    className="flex items-center justify-between gap-3 py-3 transition hover:text-amber-800"
                  >
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-stone-900">
                          {a.label}
                        </span>
                        <Pill tone={a.tone}>{a.tag}</Pill>
                      </span>
                      <span className="mt-0.5 block text-xs text-stone-600">
                        {a.detail}
                      </span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-amber-700" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Church contributions"
          aside={
            <Link
              to="/churches"
              className="text-xs font-semibold text-amber-800 hover:underline"
            >
              Open checklist
            </Link>
          }
        >
          <div className="flex items-baseline gap-2">
            <span className="font-display text-3xl font-bold tabular-nums text-amber-950">
              {churchesPaid}
            </span>
            <span className="text-sm text-stone-600">
              of {churchesTotal} churches paid · {churchPct}%
            </span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-amber-100/70">
            <div
              className="h-full rounded-full bg-[#c97a12] transition-[width] duration-700"
              style={{ width: `${churchPct}%` }}
            />
          </div>
          <dl className="mt-4 space-y-1.5 text-sm">
            {canViewFinance && (
              <div className="flex justify-between gap-3">
                <dt className="text-stone-600">Collected</dt>
                <dd className="font-semibold tabular-nums text-stone-900">
                  {formatCurrency(o?.church_contributions_total ?? 0)}
                </dd>
              </div>
            )}
            <div className="flex justify-between gap-3">
              <dt className="text-stone-600">Not yet paid</dt>
              <dd className="font-semibold tabular-nums text-stone-900">
                {churchesUnpaid}
              </dd>
            </div>
            {o?.top_church && (
              <div className="flex justify-between gap-3">
                <dt className="shrink-0 text-stone-600">Largest delegation</dt>
                <dd className="truncate text-right font-semibold text-stone-900">
                  {o.top_church.church_name} ({o.top_church.count})
                </dd>
              </div>
            )}
          </dl>
        </Panel>

        <Panel title="Delegates by role">
          {(o?.roles ?? []).filter((r) => r.count > 0).length === 0 ? (
            <p className="text-sm text-stone-600">
              No delegates registered yet.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {(o?.roles ?? [])
                .filter((r) => r.count > 0)
                .map((r) => {
                  const pct =
                    confirmed > 0 ? Math.round((r.count / confirmed) * 100) : 0;
                  return (
                    <li key={r.role}>
                      <div className="flex items-baseline justify-between text-sm">
                        <span className="font-medium text-stone-800">
                          {formatRoleLabel(r.role)}
                        </span>
                        <span className="tabular-nums text-stone-900">
                          <span className="font-semibold">{r.count}</span>
                          <span className="ml-2 inline-block w-9 text-right text-xs text-stone-500">
                            {pct}%
                          </span>
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-amber-100/70">
                        <div
                          className="h-full rounded-full bg-[#c97a12] transition-[width] duration-700"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
};
