import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  CreditCard,
  Download,
  UserPlus,
  Users,
} from 'lucide-react';
import { api } from '../api/client';
import type { Delegate } from '../types';
import { Spinner } from '../components/ui/Spinner';
import { EmptyState } from '../components/ui/EmptyState';
import { useToast } from '../context/ToastContext';
import { downloadBlob, formatFullName, formatRoleLabel } from '../utils/format';

export const RegistrationSummaryPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const toast = useToast();

  const [delegates, setDelegates] = useState<Delegate[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadingAll, setDownloadingAll] = useState(false);
  const [downloadingSingle, setDownloadingSingle] = useState<number | null>(null);

  const idsParam = searchParams.get('ids') || '';

  useEffect(() => {
    const ids = idsParam
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);

    if (ids.length === 0) {
      setLoading(false);
      return;
    }

    setLoading(true);
    api.delegates
      .byIds(ids)
      .then(setDelegates)
      .catch(() => toast.error('Failed to load newly registered delegates'))
      .finally(() => setLoading(false));
  }, [idsParam, toast]);

  const handleDownloadAll = async () => {
    if (delegates.length === 0) return;
    setDownloadingAll(true);
    try {
      if (delegates.length === 1) {
        const d = delegates[0];
        const blob = await api.delegates.downloadIdCard(d.id);
        downloadBlob(blob, `SIDLAK2026_${d.last_name}_${d.first_name}.pdf`);
      } else {
        const blob = await api.delegates.downloadBulkIdCards(
          delegates.map((d) => d.id)
        );
        downloadBlob(blob, 'SIDLAK2026_delegate_ids.pdf');
      }
      toast.success('ID Cards downloaded!', 'Ready for printing.');
    } catch {
      toast.error('Failed to download PDF ID Cards');
    } finally {
      setDownloadingAll(false);
    }
  };

  const handleDownloadSingle = async (d: Delegate) => {
    setDownloadingSingle(d.id);
    try {
      const blob = await api.delegates.downloadIdCard(d.id);
      downloadBlob(blob, `SIDLAK2026_${d.last_name}_${d.first_name}.pdf`);
    } catch {
      toast.error('Failed to download ID card');
    } finally {
      setDownloadingSingle(null);
    }
  };

  if (loading) {
    return <Spinner label="Loading registration summary..." />;
  }

  if (delegates.length === 0) {
    return (
      <div className="fi-card">
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No delegates specified"
          description="No recently registered delegate IDs were found in the URL."
          action={
            <Link to="/delegates" className="fi-btn-primary">
              Go to Delegates
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Success Banner */}
      <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-white to-amber-50/50 p-6 shadow-card">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                Registration Complete!
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Successfully registered{' '}
                <span className="font-bold text-slate-900">{delegates.length}</span>{' '}
                delegate{delegates.length === 1 ? '' : 's'} from{' '}
                <span className="font-semibold text-amber-800">
                  {delegates[0].church_name}
                </span>
                .
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadAll}
              disabled={downloadingAll}
              className="fi-btn-primary"
            >
              <CreditCard className="h-4 w-4" />
              {downloadingAll
                ? 'Generating PDF...'
                : delegates.length === 1
                  ? 'Download ID Card'
                  : `Download All ${delegates.length} ID Cards`}
            </button>
            <Link to="/delegates/create" className="fi-btn-secondary">
              <UserPlus className="h-4 w-4" />
              Register More
            </Link>
            <Link to="/delegates" className="fi-btn-secondary">
              Done
            </Link>
          </div>
        </div>
      </div>

      {/* Summary Table */}
      <div className="fi-card overflow-hidden">
        <div className="border-b border-slate-100 px-6 py-4">
          <h2 className="text-sm font-bold text-slate-900">
            Registered Delegates ({delegates.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-stone-200/80 text-left text-sm">
            <thead className="bg-stone-50/70 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              <tr>
                <th className="px-6 py-3">Delegate</th>
                <th className="px-6 py-3">Age</th>
                <th className="px-6 py-3">Role</th>
                <th className="px-6 py-3 text-center">PK</th>
                <th className="px-6 py-3">Church &amp; District</th>
                <th className="px-6 py-3 text-right">ID Card</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 bg-white">
              {delegates.map((d) => (
                <tr key={d.id} className="hover:bg-amber-50/30">
                  <td className="px-6 py-3">
                    <div className="font-medium text-stone-900">
                      {formatFullName(d)}
                    </div>
                    {d.nickname && (
                      <div className="text-xs text-stone-500">
                        &ldquo;{d.nickname}&rdquo;
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-6 py-3">
                    <span className="font-medium tabular-nums text-stone-900">
                      {d.age ?? '—'}
                    </span>
                    <span className="ml-2 text-xs text-stone-400">
                      {d.age_category}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-6 py-3 text-stone-700">
                    {formatRoleLabel(d.role)}
                  </td>
                  <td className="whitespace-nowrap px-6 py-3 text-center">
                    {d.is_pk ? (
                      <span className="text-xs font-semibold text-amber-700">
                        Yes
                      </span>
                    ) : (
                      <span className="text-stone-300">—</span>
                    )}
                  </td>
                  <td className="px-6 py-3">
                    <div className="font-medium text-stone-800">{d.church_name}</div>
                    <div className="mt-0.5 text-xs text-stone-500">
                      <span className="font-medium text-stone-600">{d.zone_name}</span>
                      <span className="mx-1.5 text-stone-300">·</span>
                      <span>{d.circuit_name}</span>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-6 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleDownloadSingle(d)}
                      disabled={downloadingSingle === d.id}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 transition hover:border-amber-300 hover:bg-amber-50/70 hover:text-amber-900"
                    >
                      <Download className="h-3.5 w-3.5 text-stone-400" />
                      {downloadingSingle === d.id ? '...' : 'ID'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
