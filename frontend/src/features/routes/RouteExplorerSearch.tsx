import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FC,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import {
  Building2,
  Bus,
  Loader2,
  Map,
  MapPin,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  fetchCatalogSuggestions,
  type BusOperatorOption,
  type CatalogSuggestionsResponse,
  type RouteTierFilter,
} from '../../api/catalogApi';

export type ActiveSearchSelection =
  | { kind: 'stop'; id: string; label: string; meta: string }
  | { kind: 'city'; id: string; label: string; meta: string }
  | { kind: 'district'; district: string; label: string; meta: string }
  | null;

export interface RouteFiltersState {
  tier: RouteTierFilter;
  serviceType: '' | 'Government' | 'Private';
  operatorId: string;
  isAc: boolean | null;
}

interface RouteExplorerSearchProps {
  queryText: string;
  onQueryTextChange: (value: string) => void;
  selection: ActiveSearchSelection;
  onSelectEntity: (selection: ActiveSearchSelection) => void;
  onSelectRouteDirect: (routeId: string) => void;
  filters: RouteFiltersState;
  onChangeFilters: (next: RouteFiltersState) => void;
  operators: BusOperatorOption[];
  totalElements: number;
  rangeStart: number;
  rangeEnd: number;
  isLoading: boolean;
  hasActiveFilters: boolean;
  onResetAll: () => void;
}

type FlatSuggestion =
  | { key: string; type: 'route'; routeId: string; title: string; subtitle: string; badge: string }
  | { key: string; type: 'stop'; stopId: string; title: string; subtitle: string; badge: string }
  | { key: string; type: 'city'; cityId: string; title: string; subtitle: string; badge: string }
  | {
      key: string;
      type: 'district';
      district: string;
      title: string;
      subtitle: string;
      badge: string;
    };

const TIER_OPTIONS: { id: RouteTierFilter; label: string }[] = [
  { id: '', label: 'All services' },
  { id: 'city', label: 'City & Mini' },
  { id: 'commuter', label: 'AC Commuter' },
  { id: 'express', label: 'Intercity' },
  { id: 'district', label: 'Regional' },
];

export const RouteExplorerSearch: FC<RouteExplorerSearchProps> = ({
  queryText,
  onQueryTextChange,
  selection,
  onSelectEntity,
  onSelectRouteDirect,
  filters,
  onChangeFilters,
  operators,
  totalElements,
  rangeStart,
  rangeEnd,
  isLoading,
  hasActiveFilters,
  onResetAll,
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<CatalogSuggestionsResponse | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  useEffect(() => {
    const trimmed = queryText.trim();
    if (!trimmed || selection) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSuggestionsLoading(true);
      fetchCatalogSuggestions(trimmed, controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) {
            setSuggestions(res);
            setDropdownOpen(true);
            setActiveIndex(-1);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setSuggestions(null);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setSuggestionsLoading(false);
          }
        });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [queryText, selection]);

  const activeSuggestions = queryText.trim() && !selection ? suggestions : null;

  const flatItems = useMemo<FlatSuggestion[]>(() => {
    if (!activeSuggestions) return [];
    const list: FlatSuggestion[] = [];
    for (const r of activeSuggestions.routes) {
      list.push({
        key: `route-${r.routeId}`,
        type: 'route',
        routeId: r.routeId,
        title: `${r.publicRouteNumber} · ${r.directionLabel}`,
        subtitle: `${r.originStopName} → ${r.destinationStopName} · ${r.operatorName}`,
        badge: 'Route',
      });
    }
    for (const s of activeSuggestions.stops) {
      list.push({
        key: `stop-${s.stopId}`,
        type: 'stop',
        stopId: s.stopId,
        title: s.stopName,
        subtitle: `${s.locality}, ${s.district}`,
        badge: 'Stop',
      });
    }
    for (const c of activeSuggestions.cities) {
      list.push({
        key: `city-${c.cityId}`,
        type: 'city',
        cityId: c.cityId,
        title: c.cityName,
        subtitle: `${c.district} · ${c.stopCount} mapped stops`,
        badge: 'City',
      });
    }
    for (const d of activeSuggestions.districts) {
      list.push({
        key: `district-${d.district}`,
        type: 'district',
        district: d.district,
        title: d.district,
        subtitle: `All routes stopping in ${d.district} (${d.stopCount} stops)`,
        badge: 'District',
      });
    }
    return list;
  }, [activeSuggestions]);

  const handleChooseSuggestion = (item: FlatSuggestion) => {
    setDropdownOpen(false);
    setActiveIndex(-1);
    if (item.type === 'route') {
      onSelectRouteDirect(item.routeId);
      return;
    }
    if (item.type === 'stop') {
      onSelectEntity({ kind: 'stop', id: item.stopId, label: item.title, meta: item.subtitle });
      onQueryTextChange('');
      return;
    }
    if (item.type === 'city') {
      onSelectEntity({ kind: 'city', id: item.cityId, label: item.title, meta: item.subtitle });
      onQueryTextChange('');
      return;
    }
    onSelectEntity({
      kind: 'district',
      district: item.district,
      label: item.title,
      meta: 'District filter',
    });
    onQueryTextChange('');
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (!dropdownOpen || flatItems.length === 0) {
      if (e.key === 'Escape') setDropdownOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? flatItems.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && flatItems[activeIndex]) {
      e.preventDefault();
      handleChooseSuggestion(flatItems[activeIndex]);
    } else if (e.key === 'Escape') {
      setDropdownOpen(false);
    }
  };

  const renderBadgeIcon = (type: FlatSuggestion['type']) => {
    if (type === 'route') return <Bus className="w-3.5 h-3.5 text-[#0B2341]" />;
    if (type === 'stop') return <MapPin className="w-3.5 h-3.5 text-[#FC7728]" />;
    if (type === 'city') return <Building2 className="w-3.5 h-3.5 text-[#00522C]" />;
    return <Map className="w-3.5 h-3.5 text-ink-muted" />;
  };

  return (
    <section
      aria-label="Search and filter bus routes"
      className="bg-surface rounded-2xl border border-[#EAE8E4] shadow-xs p-4 sm:p-5 space-y-4"
    >
      {/* Single Primary Explorer Search Field with Grouped Autocomplete */}
      <div ref={containerRef} className="relative">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              role="combobox"
              aria-expanded={dropdownOpen && flatItems.length > 0}
              aria-autocomplete="list"
              aria-label="Search by bus number, stop or city"
              value={selection ? `${selection.label} (${selection.meta})` : queryText}
              onFocus={() => {
                if (!selection && flatItems.length > 0) setDropdownOpen(true);
              }}
              onChange={(e) => {
                if (selection) onSelectEntity(null);
                onQueryTextChange(e.target.value);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Search by bus number, stop or city (e.g. GL-03, Barasat, 3C/1, Siliguri)..."
              className="w-full pl-10 pr-10 py-3 rounded-xl bg-[#FBF9F5] border border-[#EAE8E4] text-xs sm:text-sm font-medium text-brand placeholder:text-ink-muted/70 focus:outline-none focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/10 transition-colors"
            />
            {suggestionsLoading && (
              <Loader2 className="w-4 h-4 text-[#FC7728] animate-spin absolute right-3.5 top-1/2 -translate-y-1/2" />
            )}
            {!suggestionsLoading && (queryText || selection) && (
              <button
                type="button"
                onClick={() => {
                  onSelectEntity(null);
                  onQueryTextChange('');
                  setDropdownOpen(false);
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full hover:bg-surface-2 flex items-center justify-center text-ink-muted hover:text-brand cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="text-xs font-semibold text-ink-muted tabular-nums shrink-0 flex items-center justify-between sm:justify-end gap-3">
            <span>
              {totalElements > 0
                ? `Showing ${rangeStart}–${rangeEnd} of ${totalElements} routes`
                : isLoading
                  ? 'Searching catalog...'
                  : '0 matching routes'}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onResetAll}
                className="text-accent hover:underline font-bold cursor-pointer"
              >
                Clear all
              </button>
            )}
          </div>
        </div>

        {/* Grouped Autocomplete Dropdown */}
        {dropdownOpen && !selection && queryText.trim().length > 0 && (
          <div
            role="listbox"
            className="absolute left-0 right-0 mt-1.5 z-30 bg-surface rounded-2xl border border-[#EAE8E4] shadow-xl max-h-96 overflow-y-auto divide-y divide-[#EAE8E4]"
          >
            {flatItems.length === 0 ? (
              <div className="px-4 py-3 text-xs text-ink-muted">
                No direct stop, city, or route code suggestions — press browse below to check route descriptions too.
              </div>
            ) : (
              flatItems.map((item, idx) => (
                <button
                  key={item.key}
                  type="button"
                  role="option"
                  aria-selected={idx === activeIndex}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleChooseSuggestion(item);
                  }}
                  className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    idx === activeIndex ? 'bg-[#FFF4E5]/70' : 'hover:bg-[#FBF9F5]'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="mt-0.5 shrink-0">{renderBadgeIcon(item.type)}</span>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-ink-strong truncate">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-ink-muted truncate">{item.subtitle}</p>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full border shrink-0 ${
                      item.type === 'route'
                        ? 'bg-[#0B2341] text-white border-[#0B2341]'
                        : item.type === 'stop'
                          ? 'bg-[#FFF4E5] text-accent border-[#FC7728]/30'
                          : item.type === 'city'
                            ? 'bg-[#E3F6EC] text-[#00522C] border-[#00522C]/25'
                            : 'bg-[#F5F3EF] text-ink-muted border-[#EAE8E4]'
                    }`}
                  >
                    {item.badge}
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Active Entity Selection Pill */}
      {selection && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0B2341] text-white font-bold">
            <span className="uppercase text-[10px] tracking-wider opacity-80">
              {selection.kind}:
            </span>
            <span>{selection.label}</span>
            <button
              type="button"
              onClick={() => onSelectEntity(null)}
              aria-label={`Remove ${selection.kind} filter`}
              className="ml-1 hover:opacity-80 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </span>
          <span className="text-[11px] text-ink-muted">{selection.meta}</span>
        </div>
      )}

      {/* Independent Grouped Filters: Service Tier, Operator Type, Operator, AC */}
      <div className="pt-2.5 border-t border-[#EAE8E4] flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
        {/* Service Tier */}
        <div className="flex flex-wrap items-center gap-1.5">
          {TIER_OPTIONS.map((opt) => {
            const active = filters.tier === opt.id;
            return (
              <button
                key={opt.id || 'all-tier'}
                type="button"
                onClick={() => onChangeFilters({ ...filters, tier: opt.id })}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0B2341] border-[#0B2341] text-white'
                    : 'bg-[#FBF9F5] border-[#EAE8E4] text-brand hover:border-[#FC7728]/50'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Operator Type + Specific Operator + AC */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#EAE8E4] bg-[#FBF9F5] p-0.5">
            {(['', 'Government', 'Private'] as const).map((typeVal) => {
              const active = filters.serviceType === typeVal;
              return (
                <button
                  key={typeVal || 'all-type'}
                  type="button"
                  onClick={() => onChangeFilters({ ...filters, serviceType: typeVal })}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    active ? 'bg-[#0B2341] text-white' : 'text-ink-muted hover:text-brand'
                  }`}
                >
                  {typeVal === '' ? 'All' : typeVal}
                </button>
              );
            })}
          </div>

          <select
            aria-label="Filter by operator"
            value={filters.operatorId}
            onChange={(e) => onChangeFilters({ ...filters, operatorId: e.target.value })}
            className="px-2.5 py-1.5 rounded-xl border border-[#EAE8E4] bg-[#FBF9F5] text-xs font-semibold text-brand focus:outline-none focus:border-[#0B2341] max-w-[190px]"
          >
            <option value="">Every operator</option>
            {operators.map((op) => (
              <option key={op.operatorId} value={op.operatorId}>
                {op.operatorName} ({op.routeCount})
              </option>
            ))}
          </select>

          <button
            type="button"
            aria-pressed={filters.isAc === true}
            onClick={() =>
              onChangeFilters({ ...filters, isAc: filters.isAc === true ? null : true })
            }
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              filters.isAc === true
                ? 'bg-[#E3F6EC] border-[#00522C]/35 text-[#00522C]'
                : 'bg-[#FBF9F5] border-[#EAE8E4] text-brand hover:border-[#FC7728]/50'
            }`}
          >
            <Sparkles className="w-3 h-3" aria-hidden="true" />
            <span>AC Only</span>
          </button>
        </div>
      </div>
    </section>
  );
};
