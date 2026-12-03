import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Check,
  ChevronRight,
  GitBranch,
  MapPin,
  Search,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import type { Church } from '../../types';
import { CustomSelect } from './CustomSelect';

interface ZoneOption {
  id: number;
  zone_name: string;
}

interface CircuitOption {
  id: number;
  circuit_name: string;
  zone_id: number;
}

interface ChurchOption {
  id: number;
  church_name: string;
  circuit_id: number;
}

export interface OrgSelectionMeta {
  zoneName: string;
  circuitName: string;
  churchName: string;
}

interface OrgCascadeSelectProps {
  zoneId: string;
  circuitId: string;
  churchId: string;
  onChange: (next: { zoneId: string; circuitId: string; churchId: string }) => void;
  onMetaChange?: (meta: OrgSelectionMeta) => void;
  mode?: 'auth' | 'public';
  required?: boolean;
  layout?: 'grid' | 'stacked';
  allowAllOption?: boolean;
  enableQuickSearch?: boolean;
  showZonePills?: boolean;
}

const ZONE_PILL_STYLES: Record<number, { active: string; idle: string; dot: string }> = {
  0: {
    active: 'border-blue-500 bg-blue-50 text-blue-800 ring-2 ring-blue-500/20',
    idle: 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/40',
    dot: 'bg-blue-500',
  },
  1: {
    active: 'border-emerald-500 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-500/20',
    idle: 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/40',
    dot: 'bg-emerald-500',
  },
  2: {
    active: 'border-amber-500 bg-amber-50 text-amber-900 ring-2 ring-amber-500/20',
    idle: 'border-slate-200 bg-white text-slate-700 hover:border-amber-300 hover:bg-amber-50/40',
    dot: 'bg-amber-500',
  },
  3: {
    active: 'border-rose-500 bg-rose-50 text-rose-800 ring-2 ring-rose-500/20',
    idle: 'border-slate-200 bg-white text-slate-700 hover:border-rose-300 hover:bg-rose-50/40',
    dot: 'bg-rose-500',
  },
};

export const OrgCascadeSelect: React.FC<OrgCascadeSelectProps> = ({
  zoneId,
  circuitId,
  churchId,
  onChange,
  onMetaChange,
  mode = 'auth',
  required = false,
  layout = 'grid',
  allowAllOption = false,
  enableQuickSearch = false,
  showZonePills = false,
}) => {
  const [zones, setZones] = useState<ZoneOption[]>([]);
  const [circuits, setCircuits] = useState<CircuitOption[]>([]);
  const [churches, setChurches] = useState<ChurchOption[]>([]);
  const [allChurches, setAllChurches] = useState<Church[]>([]);
  const [loadingZones, setLoadingZones] = useState(false);
  const [loadingCircuits, setLoadingCircuits] = useState(false);
  const [loadingChurches, setLoadingChurches] = useState(false);

  // Quick search combobox state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setLoadingZones(true);
    const fetcher = mode === 'public' ? api.public.getZones() : api.zones.list();
    fetcher
      .then((res) => {
        if (active) setZones(res);
      })
      .catch(() => {
        if (active) setZones([]);
      })
      .finally(() => {
        if (active) setLoadingZones(false);
      });
    return () => {
      active = false;
    };
  }, [mode]);

  // Preload all churches for instant quick-search (both auth and public modes)
  useEffect(() => {
    if (!enableQuickSearch) return;
    let active = true;
    if (mode === 'auth') {
      api.churches
        .list()
        .then((res) => {
          if (active) setAllChurches(res);
        })
        .catch(() => {
          if (active) setAllChurches([]);
        });
    } else {
      Promise.all([
        api.public.getZones(),
        api.public.getCircuits(),
        api.public.getChurches(),
      ])
        .then(([pubZones, pubCircuits, pubChurches]) => {
          if (!active) return;
          const zoneById = new Map(pubZones.map((z) => [z.id, z]));
          const circuitById = new Map(pubCircuits.map((c) => [c.id, c]));
          const mapped: Church[] = pubChurches.map((ch) => {
            const circuit = circuitById.get(ch.circuit_id);
            const zone = circuit ? zoneById.get(circuit.zone_id) : undefined;
            return {
              id: ch.id,
              church_name: ch.church_name,
              circuit_id: ch.circuit_id,
              circuit_name: circuit?.circuit_name || '',
              zone_id: zone?.id || circuit?.zone_id || 0,
              zone_name: zone?.zone_name || '',
              delegates_count: 0,
              contribution_paid: false,
              contribution_amount: null,
              contribution_paid_at: null,
              contribution_notes: null,
            };
          });
          setAllChurches(mapped);
        })
        .catch(() => {
          if (active) setAllChurches([]);
        });
    }
    return () => {
      active = false;
    };
  }, [enableQuickSearch, mode]);

  useEffect(() => {
    if (!zoneId) {
      setCircuits([]);
      return;
    }
    let active = true;
    setLoadingCircuits(true);
    const fetcher =
      mode === 'public'
        ? api.public.getCircuits(zoneId)
        : api.circuits.list({ zone_id: zoneId });
    fetcher
      .then((res) => {
        if (active) setCircuits(res);
      })
      .catch(() => {
        if (active) setCircuits([]);
      })
      .finally(() => {
        if (active) setLoadingCircuits(false);
      });
    return () => {
      active = false;
    };
  }, [mode, zoneId]);

  useEffect(() => {
    if (!circuitId) {
      setChurches([]);
      return;
    }
    let active = true;
    setLoadingChurches(true);
    const fetcher =
      mode === 'public'
        ? api.public.getChurches(circuitId)
        : api.churches.list({ circuit_id: circuitId });
    fetcher
      .then((res) => {
        if (active) setChurches(res);
      })
      .catch(() => {
        if (active) setChurches([]);
      })
      .finally(() => {
        if (active) setLoadingChurches(false);
      });
    return () => {
      active = false;
    };
  }, [mode, circuitId]);

  // Close search dropdown on outside click
  useEffect(() => {
    if (!searchOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [searchOpen]);

  // Resolve display names and notify parent
  const resolvedMeta = useMemo<OrgSelectionMeta>(() => {
    const zName = zones.find((z) => String(z.id) === zoneId)?.zone_name || '';
    const cName = circuits.find((c) => String(c.id) === circuitId)?.circuit_name || '';
    const chFromList = churches.find((ch) => String(ch.id) === churchId)?.church_name;
    const chFromAll = allChurches.find((ch) => String(ch.id) === churchId);
    return {
      zoneName: zName || chFromAll?.zone_name || '',
      circuitName: cName || chFromAll?.circuit_name || '',
      churchName: chFromList || chFromAll?.church_name || '',
    };
  }, [zones, circuits, churches, allChurches, zoneId, circuitId, churchId]);

  useEffect(() => {
    if (onMetaChange) {
      onMetaChange(resolvedMeta);
    }
  }, [onMetaChange, resolvedMeta]);

  const filteredChurches = useMemo(() => {
    if (!enableQuickSearch || allChurches.length === 0) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allChurches.slice(0, 8);
    return allChurches
      .filter(
        (ch) =>
          ch.church_name.toLowerCase().includes(q) ||
          ch.circuit_name.toLowerCase().includes(q) ||
          ch.zone_name.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [enableQuickSearch, allChurches, searchQuery]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [searchQuery]);

  const handleQuickPick = (ch: Church) => {
    onChange({
      zoneId: String(ch.zone_id),
      circuitId: String(ch.circuit_id),
      churchId: String(ch.id),
    });
    setSearchQuery('');
    setSearchOpen(false);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!searchOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        setSearchOpen(true);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((i) => Math.min(i + 1, Math.max(filteredChurches.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && filteredChurches[highlightIdx]) {
      e.preventDefault();
      handleQuickPick(filteredChurches[highlightIdx]);
    } else if (e.key === 'Escape') {
      setSearchOpen(false);
    }
  };

  const containerCls =
    layout === 'grid'
      ? showZonePills
        ? 'grid grid-cols-1 gap-4 sm:grid-cols-2'
        : 'grid grid-cols-1 gap-4 sm:grid-cols-3'
      : 'flex flex-col gap-3.5';

  return (
    <div className="space-y-4">
      {/* Instant Church Quick-Search */}
      {enableQuickSearch && (
        <div ref={searchWrapRef} className="relative">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder={`Quick-search any of ${allChurches.length || 143} churches (e.g. Tagum, Butuan, Mati)...`}
              className="fi-input pl-10 pr-24 py-2.5 bg-slate-50/60 focus:bg-white"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <span className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400 sm:inline">
                Auto-fills all 3
              </span>
            )}
          </div>

          {searchOpen && (
            <div className="absolute z-30 mt-1.5 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
              {filteredChurches.length === 0 ? (
                <div className="px-3 py-6 text-center text-xs text-slate-500">
                  No churches matched &ldquo;{searchQuery}&rdquo;. Try another keyword or pick manually below.
                </div>
              ) : (
                <>
                  <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    {searchQuery.trim()
                      ? `${filteredChurches.length} match${filteredChurches.length === 1 ? '' : 'es'}`
                      : 'Suggested Churches — type to filter all 143'}
                  </div>
                  {filteredChurches.map((ch, idx) => {
                    const isSelected = String(ch.id) === churchId;
                    const isHighlighted = idx === highlightIdx;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onMouseEnter={() => setHighlightIdx(idx)}
                        onClick={() => handleQuickPick(ch)}
                        className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition ${
                          isHighlighted
                            ? 'bg-amber-50 text-amber-950'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <Building2 className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                            <span className="truncate text-sm font-semibold">
                              {ch.church_name}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 pl-5 text-[11px] text-slate-500">
                            <span>{ch.zone_name}</span>
                            <ChevronRight className="h-3 w-3 text-slate-300" />
                            <span>{ch.circuit_name}</span>
                          </div>
                        </div>
                        {isSelected && (
                          <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                        )}
                      </button>
                    );
                  })}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Optional One-Click Zone Quick Pills */}
      {showZonePills && (
        <div>
          <div className="mb-2 flex items-center justify-between">
            <label className="fi-label mb-0">
              Zone {required && <span className="text-rose-500">*</span>}
            </label>
            {zoneId && (
              <button
                type="button"
                onClick={() => onChange({ zoneId: '', circuitId: '', churchId: '' })}
                className="text-xs font-medium text-slate-400 hover:text-rose-600"
              >
                Reset selection
              </button>
            )}
          </div>
          {loadingZones ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[0, 1, 2, 3].map((n) => (
                <div key={n} className="h-10 animate-pulse rounded-lg bg-slate-100" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {zones.map((z, idx) => {
                const isSelected = String(z.id) === zoneId;
                const palette = ZONE_PILL_STYLES[idx % 4];
                return (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() =>
                      onChange({
                        zoneId: String(z.id),
                        circuitId: '',
                        churchId: '',
                      })
                    }
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm font-semibold transition ${
                      isSelected ? palette.active : palette.idle
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${palette.dot}`} />
                      <span className="truncate">{z.zone_name}</span>
                    </span>
                    {isSelected && <Check className="h-4 w-4 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Cascading Selects */}
      <div className={containerCls}>
        {!showZonePills && (
          <div>
            <label className="fi-label">
              Zone {required && <span className="text-rose-500">*</span>}
            </label>
            <CustomSelect
              value={zoneId}
              disabled={loadingZones}
              placeholder={
                loadingZones
                  ? 'Loading zones...'
                  : allowAllOption
                    ? 'All Zones'
                    : 'Select Zone'
              }
              options={[
                ...(allowAllOption ? [{ value: '', label: 'All Zones' }] : []),
                ...zones.map((z) => ({ value: String(z.id), label: z.zone_name })),
              ]}
              onChange={(val) =>
                onChange({
                  zoneId: val,
                  circuitId: '',
                  churchId: '',
                })
              }
              ariaLabel="Zone"
            />
          </div>
        )}

        <div>
          <label className="fi-label flex items-center gap-1.5">
            <GitBranch className="h-3.5 w-3.5 text-stone-400" />
            <span>
              Circuit / Cluster {required && <span className="text-rose-500">*</span>}
            </span>
          </label>
          <CustomSelect
            value={circuitId}
            disabled={!zoneId || loadingCircuits}
            placeholder={
              !zoneId
                ? 'Select a zone first'
                : loadingCircuits
                  ? 'Loading circuits...'
                  : allowAllOption
                    ? 'All Circuits'
                    : 'Select Circuit'
            }
            options={[
              ...(allowAllOption ? [{ value: '', label: 'All Circuits' }] : []),
              ...circuits.map((c) => ({
                value: String(c.id),
                label: c.circuit_name,
              })),
            ]}
            onChange={(val) =>
              onChange({
                zoneId,
                circuitId: val,
                churchId: '',
              })
            }
            ariaLabel="Circuit or Cluster"
          />
        </div>

        <div>
          <label className="fi-label flex items-center gap-1.5">
            <Building2 className="h-3.5 w-3.5 text-stone-400" />
            <span>
              Church {required && <span className="text-rose-500">*</span>}
            </span>
          </label>
          <CustomSelect
            value={churchId}
            disabled={!circuitId || loadingChurches}
            searchable={churches.length >= 6}
            placeholder={
              !circuitId
                ? 'Select a circuit first'
                : loadingChurches
                  ? 'Loading churches...'
                  : allowAllOption
                    ? 'All Churches'
                    : 'Select Church'
            }
            options={[
              ...(allowAllOption ? [{ value: '', label: 'All Churches' }] : []),
              ...churches.map((ch) => ({
                value: String(ch.id),
                label: ch.church_name,
              })),
            ]}
            onChange={(val) =>
              onChange({
                zoneId,
                circuitId,
                churchId: val,
              })
            }
            ariaLabel="Church"
          />
        </div>
      </div>

      {/* Assigned Breadcrumb Pill (shown in enhanced mode once complete) */}
      {(enableQuickSearch || showZonePills) &&
        zoneId &&
        circuitId &&
        churchId &&
        resolvedMeta.churchName && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5 font-medium text-emerald-900">
              <MapPin className="h-3.5 w-3.5 text-emerald-600" />
              <span>{resolvedMeta.zoneName}</span>
              <ChevronRight className="h-3.5 w-3.5 text-emerald-400" />
              <span>{resolvedMeta.circuitName}</span>
              <ChevronRight className="h-3.5 w-3.5 text-emerald-400" />
              <span className="font-bold">{resolvedMeta.churchName}</span>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
              <Check className="h-3 w-3" />
              Assigned
            </span>
          </div>
        )}
    </div>
  );
};
