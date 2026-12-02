import { useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Bus,
  ChevronLeft,
  ChevronRight,
  Compass,
  RefreshCw,
} from 'lucide-react';
import {
  fetchCatalogOperators,
  fetchPagedCatalogRoutes,
  type BusOperatorOption,
  type CatalogRouteSummary,
  type PagedCatalogRoutes,
} from '../api/catalogApi';
import { RouteCard } from '../features/routes/RouteCard';
import { RouteDetailModal } from '../features/routes/RouteDetailModal';
import {
  RouteExplorerSearch,
  type ActiveSearchSelection,
  type RouteFiltersState,
} from '../features/routes/RouteExplorerSearch';

const PAGE_SIZE = 6;

// Team-curated database route IDs showcasing directional intercity & distinct Kolkata local services
const FEATURED_ROUTE_IDS = [
  'RT_GL_KOL_SLG_UP',
  'RT_SHY_KOL_SLG_UP',
  'RT_BY_1_UP',
  'RT_BY_3C1_UP',
];

const INITIAL_FILTERS: RouteFiltersState = {
  tier: '',
  serviceType: '',
  operatorId: '',
  isAc: null,
};

function buildPageNumbers(currentPage: number, totalPages: number): (number | 'ellipsis')[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  const pages: (number | 'ellipsis')[] = [0];
  const start = Math.max(1, currentPage - 1);
  const end = Math.min(totalPages - 2, currentPage + 1);
  if (start > 1) pages.push('ellipsis');
  for (let i = start; i <= end; i++) pages.push(i);
  if (end < totalPages - 2) pages.push('ellipsis');
  pages.push(totalPages - 1);
  return pages;
}

export const RoutesPage: FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeRouteId = searchParams.get('routeId');

  const [queryInput, setQueryInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selection, setSelection] = useState<ActiveSearchSelection>(null);
  const [filters, setFilters] = useState<RouteFiltersState>(INITIAL_FILTERS);
  const [page, setPage] = useState(0);

  const [operators, setOperators] = useState<BusOperatorOption[]>([]);
  const [featuredRoutes, setFeaturedRoutes] = useState<CatalogRouteSummary[]>([]);
  const [routesPage, setRoutesPage] = useState<PagedCatalogRoutes | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const directoryTopRef = useRef<HTMLDivElement>(null);

  // Debounce free-text query without disturbing selection chips
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(queryInput.trim());
      setPage(0);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  // Load real operator options & curated Featured team picks once
  useEffect(() => {
    const controller = new AbortController();

    fetchCatalogOperators(controller.signal)
      .then((ops) => {
        if (!controller.signal.aborted) setOperators(ops);
      })
      .catch(() => {});

    fetchPagedCatalogRoutes({
      page: 0,
      size: FEATURED_ROUTE_IDS.length,
      routeIds: FEATURED_ROUTE_IDS,
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) setFeaturedRoutes(res.items);
      })
      .catch(() => {});

    return () => controller.abort();
  }, [reloadNonce]);

  const hasActiveFilters = Boolean(
    debouncedQuery ||
      selection !== null ||
      filters.tier !== '' ||
      filters.serviceType !== '' ||
      filters.operatorId !== '' ||
      filters.isAc !== null
  );

  // Fetch filtered & deduplicated routes from Spring Boot + PostgreSQL
  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve().then(() => {
      if (!controller.signal.aborted) {
        setIsLoading(true);
        setError(null);
      }
    });

    fetchPagedCatalogRoutes({
      page,
      size: PAGE_SIZE,
      q: selection ? '' : debouncedQuery,
      stopId: selection?.kind === 'stop' ? selection.id : '',
      cityId: selection?.kind === 'city' ? selection.id : '',
      district: selection?.kind === 'district' ? selection.district : '',
      operatorId: filters.operatorId,
      serviceType: filters.serviceType,
      tier: filters.tier,
      isAc: filters.isAc,
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setRoutesPage(res);
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted && (err as { name?: string })?.name !== 'AbortError') {
          setError(err instanceof Error ? err.message : 'Unable to fetch bus routes right now.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [page, debouncedQuery, selection, filters, reloadNonce]);

  const openRouteDetail = useCallback(
    (routeId: string) => {
      const next = new URLSearchParams(searchParams);
      next.set('routeId', routeId);
      setSearchParams(next);
    },
    [searchParams, setSearchParams]
  );

  const closeRouteDetail = useCallback(() => {
    const next = new URLSearchParams(searchParams);
    next.delete('routeId');
    setSearchParams(next);
  }, [searchParams, setSearchParams]);

  const handleSelectEntity = useCallback((nextSelection: ActiveSearchSelection) => {
    setSelection(nextSelection);
    setPage(0);
  }, []);

  const handleChangeFilters = useCallback((next: RouteFiltersState) => {
    setFilters(next);
    setPage(0);
  }, []);

  const handleResetAll = useCallback(() => {
    setQueryInput('');
    setDebouncedQuery('');
    setSelection(null);
    setFilters(INITIAL_FILTERS);
    setPage(0);
  }, []);

  const handlePageChange = useCallback((nextPage: number) => {
    setPage(nextPage);
    directoryTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const handleBrowseCorridor = useCallback((cityId: string, label: string, meta: string) => {
    setQueryInput('');
    setDebouncedQuery('');
    setSelection({ kind: 'city', id: cityId, label, meta });
    setFilters({ ...INITIAL_FILTERS, tier: 'express' });
    setPage(0);
  }, []);

  const items = routesPage?.items ?? [];
  const totalElements = routesPage?.totalElements ?? 0;
  const totalPages = routesPage?.totalPages ?? 0;
  const rangeStart = totalElements === 0 ? 0 : page * PAGE_SIZE + 1;
  const rangeEnd = Math.min(totalElements, (page + 1) * PAGE_SIZE);
  const pageNumbers = useMemo(() => buildPageNumbers(page, totalPages), [page, totalPages]);

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      {/* Rider-First Header */}
      <header className="max-w-3xl mx-auto text-center space-y-2">
        <span className="text-xs font-bold uppercase tracking-wider text-accent">
          West Bengal Bus Directory
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-ink-strong tracking-tight">
          Explore bus routes
        </h1>
        <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
          Find routes by bus number, stop or city. See where each bus goes and where you can get on or off.
        </p>
      </header>

      {/* Primary Stop / City / Route Number Search & Filters */}
      <div ref={directoryTopRef}>
        <RouteExplorerSearch
          queryText={queryInput}
          onQueryTextChange={setQueryInput}
          selection={selection}
          onSelectEntity={handleSelectEntity}
          onSelectRouteDirect={openRouteDetail}
          filters={filters}
          onChangeFilters={handleChangeFilters}
          operators={operators}
          totalElements={totalElements}
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
          isLoading={isLoading}
          hasActiveFilters={hasActiveFilters}
          onResetAll={handleResetAll}
        />
      </div>

      {/* Featured Section (Only shown before search/filtering so results always come first) */}
      {!hasActiveFilters && featuredRoutes.length > 0 && (
        <section aria-label="Featured routes" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-[#FC7728]" aria-hidden="true" />
              <h2 className="text-base sm:text-lg font-extrabold text-ink-strong">
                Featured routes
              </h2>
              <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#FFF4E5] text-accent border border-[#FC7728]/25">
                Editor picks
              </span>
            </div>

            {/* Corridor Browsing Shortcut (Opens distinct operator routes) */}
            <button
              type="button"
              onClick={() =>
                handleBrowseCorridor(
                  'CITY_SILIGURI',
                  'Siliguri',
                  'Darjeeling · Intercity corridor operators'
                )
              }
              className="inline-flex items-center gap-1.5 text-xs font-bold text-accent hover:text-brand transition-colors cursor-pointer self-start sm:self-center"
            >
              <span>Browse Kolkata → Siliguri operators</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
            {featuredRoutes.map((route) => (
              <RouteCard
                key={`featured-${route.routeId}`}
                route={route}
                onViewRoute={(r) => openRouteDetail(r.routeId)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Results / Full Browsable Directory */}
      <section aria-label="Route directory" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-extrabold text-ink-strong">
            {hasActiveFilters ? 'Matching routes' : 'Browse all routes'}
          </h2>
          {totalElements > 0 && (
            <span className="text-xs font-semibold text-ink-muted tabular-nums">
              {totalElements} {totalElements === 1 ? 'route' : 'routes'}
            </span>
          )}
        </div>

        {/* Error Recovery State */}
        {error && (
          <div className="rounded-2xl border border-danger/25 bg-[#FFF8F6] p-6 text-center space-y-3">
            <p className="text-sm font-bold text-danger">{error}</p>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2341] text-white text-xs font-bold hover:bg-[#000D21] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {isLoading && !routesPage ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
            {Array.from({ length: PAGE_SIZE }).map((_, idx) => (
              <div
                key={idx}
                className="bg-surface rounded-2xl border border-[#EAE8E4] p-5 space-y-3 animate-pulse"
              >
                <div className="flex justify-between">
                  <div className="h-5 w-28 rounded bg-surface-2" />
                  <div className="h-5 w-16 rounded-full bg-surface-2" />
                </div>
                <div className="h-5 w-3/4 rounded bg-surface-2" />
                <div className="h-12 w-full rounded-xl bg-surface-2" />
                <div className="h-8 w-28 rounded-xl bg-surface-2 ml-auto" />
              </div>
            ))}
          </div>
        ) : items.length === 0 && !error ? (
          <div className="bg-surface rounded-2xl border border-[#EAE8E4] p-10 text-center space-y-3">
            <Bus className="w-8 h-8 text-accent mx-auto opacity-80" />
            <h3 className="text-lg font-extrabold text-brand">No matching routes found</h3>
            <p className="text-xs sm:text-sm text-ink-muted max-w-md mx-auto leading-relaxed">
              {selection?.kind === 'stop'
                ? `No routes currently list ${selection.label} in recorded origin, terminus, or itemized stop visits.`
                : 'Try clearing a filter or searching by another route number, stop, or city.'}
            </p>
            <button
              type="button"
              onClick={handleResetAll}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FC7728] hover:bg-[#eb671b] text-[#0B2341] text-xs font-extrabold cursor-pointer"
            >
              <span>Browse all routes</span>
            </button>
          </div>
        ) : (
          <div
            className={`grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5 transition-opacity duration-150 ${
              isLoading ? 'opacity-65' : 'opacity-100'
            }`}
          >
            {items.map((route) => (
              <RouteCard
                key={route.routeId}
                route={route}
                onViewRoute={(r) => openRouteDetail(r.routeId)}
              />
            ))}
          </div>
        )}

        {/* Pagination Controls */}
        {totalPages > 1 && (
          <nav
            aria-label="Routes pagination"
            className="mt-6 pt-5 border-t border-[#EAE8E4] flex flex-col sm:flex-row items-center justify-between gap-4"
          >
            <p className="text-xs font-semibold text-ink-muted tabular-nums">
              Page {page + 1} of {totalPages} · Showing {rangeStart}–{rangeEnd} of {totalElements}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <button
                type="button"
                disabled={!routesPage?.hasPrevious || isLoading}
                onClick={() => handlePageChange(page - 1)}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#EAE8E4] bg-surface hover:bg-surface-2 disabled:opacity-45 disabled:cursor-not-allowed text-xs font-bold text-brand transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>

              {pageNumbers.map((item, idx) =>
                item === 'ellipsis' ? (
                  <span key={`e-${idx}`} className="px-2 text-xs font-bold text-ink-muted">
                    …
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    disabled={isLoading}
                    aria-current={item === page ? 'page' : undefined}
                    onClick={() => handlePageChange(item)}
                    className={`min-w-[36px] h-9 px-2.5 rounded-xl text-xs font-extrabold border tabular-nums transition-colors cursor-pointer ${
                      item === page
                        ? 'bg-[#0B2341] border-[#0B2341] text-white shadow-2xs'
                        : 'bg-surface border-[#EAE8E4] text-brand hover:bg-surface-2'
                    }`}
                  >
                    {item + 1}
                  </button>
                )
              )}

              <button
                type="button"
                disabled={!routesPage?.hasNext || isLoading}
                onClick={() => handlePageChange(page + 1)}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#EAE8E4] bg-surface hover:bg-surface-2 disabled:opacity-45 disabled:cursor-not-allowed text-xs font-bold text-brand transition-colors cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </nav>
        )}
      </section>

      {/* Shareable Route Detail Drawer/Modal */}
      <RouteDetailModal
        routeId={activeRouteId}
        highlightedStopId={selection?.kind === 'stop' ? selection.id : null}
        highlightedQuery={debouncedQuery}
        onSelectRouteId={openRouteDetail}
        onClose={closeRouteDetail}
      />
    </div>
  );
};

export default RoutesPage;
