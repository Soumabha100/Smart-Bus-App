import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  Eye,
  MoreVertical,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { adminApi } from '../api/adminApi'
import { useAdminAuth } from '../auth/adminAuthHook'
import { ReauthDeleteModal } from '../components/AdminDialogs'
import { AdminShell } from '../components/AdminShell'
import {
  ServiceInspectorDrawer,
  ServiceStatusBadge,
  type ServiceRowSummary,
} from '../components/ServiceInspectorDrawer'
import {
  ADMIN_DROPDOWN_VARIANTS,
  ADMIN_EASE,
  ADMIN_TAP_SCALE,
} from '../components/adminMotionConfig'

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const

type SortOption =
  | 'route_asc'
  | 'name_asc'
  | 'fare_asc'
  | 'fare_desc'
  | 'status_asc'
  | 'created_desc'

const SORT_PARAMS: Record<SortOption, { sortBy?: string; sortDir?: string }> = {
  route_asc: {},
  name_asc: { sortBy: 'published_bus_name', sortDir: 'asc' },
  fare_asc: { sortBy: 'min_fare_inr', sortDir: 'asc' },
  fare_desc: { sortBy: 'min_fare_inr', sortDir: 'desc' },
  status_asc: { sortBy: 'verification_status', sortDir: 'asc' },
  created_desc: { sortBy: 'created_at', sortDir: 'desc' },
}

function shortenId(id: string): string {
  if (!id || id.length <= 16) return id
  return `${id.slice(0, 9)}…${id.slice(-6)}`
}

function isCorridorDifferent(name: string, orig: string, dest: string): boolean {
  if (!orig || !dest) return false
  const normName = name.toLowerCase().replace(/\s+to\s+/g, '→').replace(/\s+/g, '')
  const normCorr = `${orig}→${dest}`.toLowerCase().replace(/\s+/g, '')
  return normName !== normCorr
}

function buildPageNumbers(current1Based: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, i) => i + 1)
  }
  if (current1Based <= 3) {
    return [1, 2, 3, 'ellipsis', totalPages]
  }
  if (current1Based >= totalPages - 2) {
    return [1, 'ellipsis', totalPages - 2, totalPages - 1, totalPages]
  }
  return [1, 'ellipsis', current1Based - 1, current1Based, current1Based + 1, 'ellipsis', totalPages]
}

export function BusServicesListPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAdminAuth()
  const prefersReduced = useReducedMotion()
  const [searchParams, setSearchParams] = useSearchParams()

  const [inspectTarget, setInspectTarget] = useState<{
    routeId: string
    summary: ServiceRowSummary
  } | null>(null)
  const [deleteKey, setDeleteKey] = useState<string | null>(null)
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const menuContainerRef = useRef<HTMLDivElement | null>(null)

  const q = searchParams.get('q') ?? ''
  const isAcParam = searchParams.get('isAc') ?? ''
  const serviceTypeParam = searchParams.get('serviceType') ?? ''
  const sortParam = (searchParams.get('sort') as SortOption) || 'route_asc'
  const rawSize = Number(searchParams.get('size') ?? '10')
  const pageSize = PAGE_SIZE_OPTIONS.includes(rawSize as (typeof PAGE_SIZE_OPTIONS)[number])
    ? rawSize
    : 10
  const page = Math.max(0, Number(searchParams.get('page') ?? '0') || 0)

  const [searchDraft, setSearchDraft] = useState(q)
  const [prevQ, setPrevQ] = useState(q)
  const searchDebounceRef = useRef<number | null>(null)

  if (q !== prevQ) {
    setPrevQ(q)
    setSearchDraft(q)
  }

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current !== null) {
        window.clearTimeout(searchDebounceRef.current)
      }
    }
  }, [])

  const handleSearchChange = (value: string) => {
    setSearchDraft(value)
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current)
    }
    searchDebounceRef.current = window.setTimeout(() => {
      const next = new URLSearchParams(searchParams)
      if (value.trim()) {
        next.set('q', value)
      } else {
        next.delete('q')
      }
      next.delete('page')
      setSearchParams(next)
    }, 200)
  }

  const commitParams = (patch: {
    q?: string
    isAc?: string
    serviceType?: string
    sort?: SortOption
    size?: number
    page?: number
  }) => {
    const nextQ = patch.q !== undefined ? patch.q : q
    const nextAc = patch.isAc !== undefined ? patch.isAc : isAcParam
    const nextSvcType = patch.serviceType !== undefined ? patch.serviceType : serviceTypeParam
    const nextSort = patch.sort !== undefined ? patch.sort : sortParam
    const nextSize = patch.size !== undefined ? patch.size : pageSize
    const nextPage = patch.page !== undefined ? patch.page : page

    const next = new URLSearchParams()
    if (nextQ.trim()) next.set('q', nextQ)
    if (nextAc) next.set('isAc', nextAc)
    if (nextSvcType) next.set('serviceType', nextSvcType)
    if (nextSort && nextSort !== 'route_asc') next.set('sort', nextSort)
    if (nextSize !== 10) next.set('size', String(nextSize))
    if (nextPage > 0) next.set('page', String(nextPage))
    setSearchParams(next)
  }

  // Close overflow row menu on outside pointer or Escape
  useEffect(() => {
    if (!openMenuId) return
    const onPointerDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenuId(null)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null)
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [openMenuId])

  const sortConfig = SORT_PARAMS[sortParam] ?? {}

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['admin-services', q, isAcParam, serviceTypeParam, sortParam, page, pageSize],
    queryFn: () =>
      adminApi.listResource('bus_services', {
        q,
        isAc: isAcParam === 'true' ? true : isAcParam === 'false' ? false : undefined,
        serviceType: serviceTypeParam || undefined,
        sortBy: sortConfig.sortBy,
        sortDir: sortConfig.sortDir,
        page,
        size: pageSize,
      }),
    placeholderData: keepPreviousData,
  })

  const clearAllFilters = () => {
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current)
      searchDebounceRef.current = null
    }
    setSearchDraft('')
    setSearchParams(new URLSearchParams())
  }

  const hasActiveFilters =
    Boolean(q.trim()) ||
    Boolean(isAcParam) ||
    Boolean(serviceTypeParam) ||
    sortParam !== 'route_asc'

  const totalElements = data?.totalElements ?? 0
  const effectivePageSize = data?.size ?? pageSize
  const totalPages = Math.max(1, data?.totalPages ?? 1)
  const currentPage0 = data?.page ?? page
  const currentPage1 = currentPage0 + 1
  const rangeStart = totalElements === 0 ? 0 : currentPage0 * effectivePageSize + 1
  const rangeEnd = Math.min((currentPage0 + 1) * effectivePageSize, totalElements)
  const pageNumbers = buildPageNumbers(currentPage1, totalPages)

  const openInspector = (row: Record<string, unknown>) => {
    const routeId = String(row.route_id ?? '')
    if (!routeId) return
    setOpenMenuId(null)
    setInspectTarget({
      routeId,
      summary: {
        routeId,
        publishedBusName: row.published_bus_name ? String(row.published_bus_name) : null,
        publicRouteNumber: row.public_route_number ? String(row.public_route_number) : null,
        originStopName: row.origin_stop_name ? String(row.origin_stop_name) : null,
        destinationStopName: row.destination_stop_name ? String(row.destination_stop_name) : null,
        operatorName: row.operator_name ? String(row.operator_name) : null,
        serviceType: row.service_type ? String(row.service_type) : null,
        direction: row.direction ? String(row.direction) : null,
      },
    })
  }

  return (
    <AdminShell
      breadcrumb="Bus Services"
      primaryAction={
        <motion.button
          type="button"
          whileTap={{ scale: ADMIN_TAP_SCALE }}
          onClick={() => navigate('/admin/services/new')}
          className="h-9 px-3.5 rounded-lg bg-[#0B2341] text-white text-[13px] font-medium hover:bg-[#0B2341]/92 inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] focus-visible:ring-offset-1"
        >
          <Plus className="w-4 h-4" />
          <span>Add Bus</span>
        </motion.button>
      }
    >
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: ADMIN_EASE }}
        className="flex flex-col gap-3.5"
      >
        {/* Page Heading */}
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <h1 className="text-[24px] leading-[1.2] font-bold tracking-tight text-[#000D21]">
              Bus Services
            </h1>
            {data && (
              <span className="text-[13px] font-medium text-[#44474E] tabular-nums">
                {totalElements.toLocaleString('en-IN')}{' '}
                {totalElements === 1 ? 'service' : 'services'}
              </span>
            )}
          </div>
        </div>

        {/* Directory Card */}
        <section
          aria-label="Bus Services directory"
          className="bg-white border border-[#E5E2DC] rounded-xl shadow-[0_1px_2px_rgba(0,13,33,0.03)] flex flex-col overflow-hidden"
        >
          {/* Integrated Search & Filtering Toolbar */}
          <div className="px-4 py-3 border-b border-[#E5E2DC] flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 bg-white">
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 flex-1 min-w-0">
              <div className="relative w-full sm:flex-1 sm:min-w-[220px] sm:max-w-[440px]">
                <Search
                  className="w-4 h-4 text-[#44474E]/75 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                />
                <input
                  type="search"
                  value={searchDraft}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  placeholder="Search by name, route code, ID, operator, or endpoint..."
                  aria-label="Search bus services"
                  className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#E5E2DC] bg-[#FBF9F5]/50 text-[13px] text-[#000D21] placeholder:text-[#44474E]/70 focus:bg-white focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none transition-colors"
                />
              </div>

              <select
                aria-label="Filter by coach type"
                value={isAcParam}
                onChange={(e) => commitParams({ isAc: e.target.value, page: 0 })}
                className="h-9 pl-3 pr-8 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none cursor-pointer"
              >
                <option value="">All Coach Types</option>
                <option value="true">AC Coaches Only</option>
                <option value="false">Non-AC Coaches Only</option>
              </select>

              <select
                aria-label="Filter by operator type"
                value={serviceTypeParam}
                onChange={(e) => commitParams({ serviceType: e.target.value, page: 0 })}
                className="h-9 pl-3 pr-8 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none cursor-pointer"
              >
                <option value="">All Operator Types</option>
                <option value="Government">Government</option>
                <option value="Private">Private</option>
              </select>

              <select
                aria-label="Sort bus services"
                value={sortParam}
                onChange={(e) => commitParams({ sort: e.target.value as SortOption, page: 0 })}
                className="h-9 pl-3 pr-8 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none cursor-pointer"
              >
                <option value="route_asc">Sort: Route ID (A–Z)</option>
                <option value="name_asc">Sort: Service Name (A–Z)</option>
                <option value="fare_asc">Sort: Min Fare (Low–High)</option>
                <option value="fare_desc">Sort: Min Fare (High–Low)</option>
                <option value="status_asc">Sort: Status</option>
                <option value="created_desc">Sort: Recently Added</option>
              </select>

              {hasActiveFilters && (
                <motion.button
                  type="button"
                  whileTap={{ scale: ADMIN_TAP_SCALE }}
                  onClick={clearAllFilters}
                  className="h-9 px-2.5 rounded-lg text-[13px] font-medium text-[#A04100] hover:bg-[#A04100]/5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                >
                  Clear filters
                </motion.button>
              )}
            </div>
          </div>

          {/* Error State */}
          {isError && (
            <div className="px-6 py-12 text-center">
              <div className="max-w-sm mx-auto space-y-2.5">
                <p className="text-[15px] font-semibold text-[#000D21]">Could not load bus services</p>
                <p className="text-[13px] text-[#44474E]">
                  {error instanceof Error
                    ? error.message
                    : 'There was a problem fetching the catalog directory.'}
                </p>
                <motion.button
                  type="button"
                  whileTap={{ scale: ADMIN_TAP_SCALE }}
                  onClick={() => void refetch()}
                  className="mt-1 h-9 px-4 rounded-lg bg-[#0B2341] text-white text-[13px] font-medium hover:bg-[#0B2341]/92 cursor-pointer"
                >
                  Retry
                </motion.button>
              </div>
            </div>
          )}

          {/* Loading Skeleton */}
          {isLoading && !isError && (
            <div className="divide-y divide-[#E5E2DC]/80" aria-busy="true" aria-label="Loading services">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div key={idx} className="h-[54px] px-4 flex items-center gap-4 animate-pulse">
                  <div className="w-24 h-4 bg-[#EFECE6] rounded" />
                  <div className="w-52 h-4 bg-[#EFECE6] rounded" />
                  <div className="w-40 h-4 bg-[#EFECE6] rounded hidden sm:block" />
                  <div className="w-36 h-4 bg-[#EFECE6] rounded hidden lg:block" />
                  <div className="ml-auto w-20 h-4 bg-[#EFECE6] rounded" />
                </div>
              ))}
            </div>
          )}

          {/* Empty State */}
          {!isLoading && !isError && data && data.items.length === 0 && (
            <div className="px-6 py-12 text-center">
              <div className="max-w-sm mx-auto space-y-2.5">
                <p className="text-[15px] font-semibold text-[#000D21]">No matching bus services</p>
                <p className="text-[13px] text-[#44474E]">
                  Try adjusting your search query, coach type, or operator filter.
                </p>
                {hasActiveFilters && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: ADMIN_TAP_SCALE }}
                    onClick={clearAllFilters}
                    className="mt-1 h-9 px-4 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] hover:bg-[#FBF9F5] cursor-pointer"
                  >
                    Clear filters
                  </motion.button>
                )}
              </div>
            </div>
          )}

          {/* Desktop Table */}
          {!isLoading && !isError && data && data.items.length > 0 && (
            <>
              <div
                className={`hidden md:block overflow-x-auto max-h-[calc(100vh-260px)] overflow-y-auto admin-table-scroll transition-opacity duration-150 ${
                  isFetching ? 'opacity-70' : 'opacity-100'
                }`}
              >
                <table className="w-full border-collapse text-left table-fixed min-w-[920px]">
                  <thead className="sticky top-0 z-10 bg-[#FAF8F4] border-b border-[#E5E2DC] text-[11px] font-semibold uppercase tracking-wider text-[#44474E]">
                    <tr>
                      <th scope="col" className="py-2.5 pl-4 pr-3 w-[15%]">
                        Route / ID
                      </th>
                      <th scope="col" className="py-2.5 px-3 w-[25%]">
                        Service / Corridor
                      </th>
                      <th scope="col" className="py-2.5 px-3 w-[18%]">
                        Operator
                      </th>
                      <th scope="col" className="py-2.5 px-3 w-[17%]">
                        Coach
                      </th>
                      <th scope="col" className="py-2.5 px-3 w-[8%] text-right whitespace-nowrap">
                        Min Fare
                      </th>
                      <th scope="col" className="py-2.5 px-3 w-[11%]">
                        Status
                      </th>
                      <th
                        scope="col"
                        className="py-2.5 pl-3 pr-4 w-[116px] text-right sticky right-0 bg-[#FAF8F4]"
                      >
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E2DC]/80 text-[13px]">
                    {data.items.map((row, idx) => {
                      const routeId = String(row.route_id ?? '')
                      const routeCode = String(row.public_route_number ?? routeId)
                      const busName =
                        row.published_bus_name !== null &&
                        row.published_bus_name !== undefined &&
                        row.published_bus_name !== ''
                          ? String(row.published_bus_name)
                          : '—'
                      const opName =
                        row.operator_name !== null &&
                        row.operator_name !== undefined &&
                        row.operator_name !== ''
                          ? String(row.operator_name)
                          : '—'
                      const orig = row.origin_stop_name ? String(row.origin_stop_name) : ''
                      const dest = row.destination_stop_name ? String(row.destination_stop_name) : ''
                      const isCircular =
                        String(row.direction ?? '').trim().toUpperCase() === 'CIRCULAR'
                      const showCorridor =
                        isCircular || isCorridorDifferent(busName, orig, dest)
                      const ac = Boolean(row.is_ac)
                      const coach = row.coach_type ? String(row.coach_type) : '—'
                      const fareDisplay =
                        row.min_fare_inr !== null &&
                        row.min_fare_inr !== undefined &&
                        row.min_fare_inr !== ''
                          ? `₹${Number(row.min_fare_inr).toLocaleString('en-IN')}`
                          : '—'
                      const isSelected = inspectTarget?.routeId === routeId
                      const isMenuOpen = openMenuId === routeId
                      const staggerDelay = idx < 10 ? idx * 0.025 : 0

                      return (
                        <motion.tr
                          key={routeId}
                          initial={prefersReduced ? false : { opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.2,
                            delay: staggerDelay,
                            ease: ADMIN_EASE,
                          }}
                          onClick={() => openInspector(row)}
                          className={`h-[54px] transition-colors cursor-pointer group ${
                            isSelected ? 'bg-[#F5F3EF]' : 'hover:bg-[#FBF9F5]/90'
                          }`}
                        >
                          <td className="py-2 pl-4 pr-3 align-middle">
                            <div className="font-semibold text-[#000D21] tabular-nums leading-tight truncate">
                              {routeCode}
                            </div>
                            <div
                              className="font-mono text-[11px] text-[#44474E] truncate max-w-[140px]"
                              title={routeId}
                            >
                              {shortenId(routeId)}
                            </div>
                          </td>

                          <td className="py-2 px-3 align-middle">
                            <div className="font-medium text-[#000D21] truncate" title={busName}>
                              {busName}
                            </div>
                            {showCorridor && orig && dest && (
                              <div
                                className="text-[12px] text-[#44474E] truncate inline-flex items-center gap-1 max-w-full"
                                title={`${orig} → ${dest}`}
                              >
                                <span className="truncate">{orig}</span>
                                {isCircular ? (
                                  <ArrowLeftRight
                                    className="w-3 h-3 text-[#FC7728] shrink-0"
                                    aria-label="Bidirectional"
                                  />
                                ) : (
                                  <span className="shrink-0">→</span>
                                )}
                                <span className="truncate">{dest}</span>
                              </div>
                            )}
                          </td>

                          <td className="py-2 px-3 align-middle text-[#44474E]">
                            <div className="truncate" title={opName}>
                              {opName}
                            </div>
                          </td>

                          <td className="py-2 px-3 align-middle">
                            <span
                              className={`inline-block align-middle px-2 py-0.5 rounded-md text-[12px] font-medium truncate max-w-full ${
                                ac
                                  ? 'bg-[#EFF3F7] text-[#0B2341]'
                                  : 'bg-[#F5F3EE] text-[#44474E]'
                              }`}
                              title={`${ac ? 'AC' : 'Non-AC'} · ${coach}`}
                            >
                              {ac ? 'AC' : 'Non-AC'} · {coach}
                            </span>
                          </td>

                          <td className="py-2 px-3 align-middle text-right font-semibold text-[#000D21] tabular-nums">
                            {fareDisplay}
                          </td>

                          <td className="py-2 px-3 align-middle">
                            <ServiceStatusBadge status={row.verification_status} />
                          </td>

                          <td
                            className={`py-2 pl-3 pr-4 align-middle text-right sticky right-0 transition-colors ${
                              isSelected
                                ? 'bg-[#F5F3EF]'
                                : 'bg-white group-hover:bg-[#FBF9F5]'
                            }`}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div
                              className="inline-flex items-center justify-end gap-1 relative"
                              ref={isMenuOpen ? menuContainerRef : undefined}
                            >
                              <motion.button
                                type="button"
                                whileTap={{ scale: ADMIN_TAP_SCALE }}
                                onClick={() => openInspector(row)}
                                className="h-7 px-2.5 rounded-md border border-[#E5E2DC] bg-white text-[12px] font-medium text-[#000D21] hover:bg-[#FBF9F5] inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                                title="Inspect service & stops"
                              >
                                <Eye className="w-3.5 h-3.5 text-[#44474E]" />
                                <span>View</span>
                              </motion.button>

                              <motion.button
                                type="button"
                                whileTap={{ scale: ADMIN_TAP_SCALE }}
                                onClick={() => setOpenMenuId(isMenuOpen ? null : routeId)}
                                aria-label={`More actions for ${busName}`}
                                aria-haspopup="menu"
                                aria-expanded={isMenuOpen}
                                className="w-7 h-7 rounded-md text-[#44474E] hover:text-[#000D21] hover:bg-[#FBF9F5] inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </motion.button>

                              <AnimatePresence>
                                {isMenuOpen && (
                                  <motion.div
                                    variants={ADMIN_DROPDOWN_VARIANTS}
                                    initial={prefersReduced ? false : 'hidden'}
                                    animate="visible"
                                    exit={prefersReduced ? undefined : 'exit'}
                                    role="menu"
                                    className="absolute right-0 top-8 z-30 w-40 bg-white border border-[#E5E2DC] rounded-lg shadow-lg py-1 text-left"
                                  >
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenMenuId(null)
                                        navigate(
                                          `/admin/services/${encodeURIComponent(routeId)}/edit`,
                                        )
                                      }}
                                      className="w-full flex items-center gap-2 px-3 py-1.5 text-[13px] text-[#000D21] hover:bg-[#FBF9F5] cursor-pointer"
                                    >
                                      <Edit3 className="w-3.5 h-3.5 text-[#44474E]" />
                                      <span>Edit</span>
                                    </button>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenMenuId(null)
                                        navigate(
                                          `/admin/services/new?duplicate=${encodeURIComponent(routeId)}`,
                                        )
                                      }}
                                      className="w-full flex items-center gap-2 px-3 py-1.5 text-[13px] text-[#000D21] hover:bg-[#FBF9F5] cursor-pointer"
                                    >
                                      <Copy className="w-3.5 h-3.5 text-[#44474E]" />
                                      <span>Duplicate</span>
                                    </button>
                                    {user?.role === 'OWNER' && (
                                      <>
                                        <div className="my-1 border-t border-[#E5E2DC]" />
                                        <button
                                          type="button"
                                          role="menuitem"
                                          onClick={() => {
                                            setOpenMenuId(null)
                                            setDeleteKey(routeId)
                                          }}
                                          className="w-full flex items-center gap-2 px-3 py-1.5 text-[13px] text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                          <span>Delete</span>
                                        </button>
                                      </>
                                    )}
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          </td>
                        </motion.tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile List View */}
              <div className="md:hidden divide-y divide-[#E5E2DC]/80">
                {data.items.map((row) => {
                  const routeId = String(row.route_id ?? '')
                  const routeCode = String(row.public_route_number ?? routeId)
                  const busName = row.published_bus_name ? String(row.published_bus_name) : '—'
                  const fareDisplay =
                    row.min_fare_inr !== null &&
                    row.min_fare_inr !== undefined &&
                    row.min_fare_inr !== ''
                      ? `₹${Number(row.min_fare_inr).toLocaleString('en-IN')}`
                      : '—'
                  return (
                    <div
                      key={routeId}
                      className="p-3.5 flex items-center justify-between gap-3 hover:bg-[#FBF9F5]"
                    >
                      <div
                        className="min-w-0 space-y-1 flex-1 cursor-pointer"
                        onClick={() => openInspector(row)}
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#000D21] tabular-nums shrink-0">
                            {routeCode}
                          </span>
                          <span className="font-medium text-[#000D21] truncate">{busName}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#44474E] tabular-nums">
                          <span>Min fare {fareDisplay}</span>
                          <span>·</span>
                          <ServiceStatusBadge status={row.verification_status} />
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <motion.button
                          type="button"
                          whileTap={{ scale: ADMIN_TAP_SCALE }}
                          onClick={() => openInspector(row)}
                          className="h-8 px-3 rounded-lg border border-[#E5E2DC] bg-white text-[12px] font-medium text-[#000D21] hover:bg-[#FBF9F5] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#44474E]" />
                          <span>View</span>
                        </motion.button>
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/admin/services/${encodeURIComponent(routeId)}/edit`)
                          }
                          aria-label={`Edit ${busName}`}
                          className="w-8 h-8 rounded-lg border border-[#E5E2DC] bg-white text-[#44474E] hover:text-[#000D21] inline-flex items-center justify-center cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Dynamic Server-Side Pagination Footer */}
              <div className="px-4 py-2.5 border-t border-[#E5E2DC] bg-white flex flex-wrap items-center justify-between gap-3 text-[13px]">
                <div className="flex flex-wrap items-center gap-3 text-[#44474E]">
                  <span className="tabular-nums font-medium text-[#000D21]">
                    {rangeStart.toLocaleString('en-IN')}–{rangeEnd.toLocaleString('en-IN')} of{' '}
                    {totalElements.toLocaleString('en-IN')}{' '}
                    {totalElements === 1 ? 'service' : 'services'}
                  </span>
                  <label className="flex items-center gap-1.5">
                    <span className="hidden sm:inline">Rows per page</span>
                    <select
                      aria-label="Rows per page"
                      value={pageSize}
                      onChange={(e) => commitParams({ size: Number(e.target.value), page: 0 })}
                      className="h-8 py-0 pl-2.5 pr-7 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none cursor-pointer"
                    >
                      {PAGE_SIZE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <nav aria-label="Pagination" className="flex items-center gap-1">
                  <motion.button
                    type="button"
                    whileTap={{ scale: ADMIN_TAP_SCALE }}
                    disabled={currentPage0 <= 0}
                    onClick={() => commitParams({ page: currentPage0 - 1 })}
                    aria-label="Previous page"
                    className="w-8 h-8 rounded-lg border border-[#E5E2DC] bg-white text-[#000D21] inline-flex items-center justify-center hover:bg-[#FBF9F5] disabled:opacity-40 disabled:pointer-events-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </motion.button>

                  {pageNumbers.map((item, i) =>
                    item === 'ellipsis' ? (
                      <span
                        key={`ellipsis-${i}`}
                        className="w-8 h-8 flex items-center justify-center text-[#44474E] select-none"
                      >
                        …
                      </span>
                    ) : (
                      <motion.button
                        key={item}
                        type="button"
                        whileTap={{ scale: ADMIN_TAP_SCALE }}
                        aria-current={item === currentPage1 ? 'page' : undefined}
                        onClick={() => commitParams({ page: item - 1 })}
                        className={`w-8 h-8 rounded-lg text-[13px] font-medium tabular-nums inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] ${
                          item === currentPage1
                            ? 'bg-[#0B2341] text-white'
                            : 'border border-[#E5E2DC] bg-white text-[#000D21] hover:bg-[#FBF9F5]'
                        }`}
                      >
                        {item}
                      </motion.button>
                    ),
                  )}

                  <motion.button
                    type="button"
                    whileTap={{ scale: ADMIN_TAP_SCALE }}
                    disabled={currentPage1 >= totalPages}
                    onClick={() => commitParams({ page: currentPage0 + 1 })}
                    aria-label="Next page"
                    className="w-8 h-8 rounded-lg border border-[#E5E2DC] bg-white text-[#000D21] inline-flex items-center justify-center hover:bg-[#FBF9F5] disabled:opacity-40 disabled:pointer-events-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </motion.button>
                </nav>
              </div>
            </>
          )}
        </section>
      </motion.div>

      {/* Read-Only Service Inspector Drawer */}
      <ServiceInspectorDrawer
        routeId={inspectTarget?.routeId ?? null}
        rowSummary={inspectTarget?.summary ?? null}
        onClose={() => setInspectTarget(null)}
      />

      {/* Owner-Authorized Reauth Delete Modal */}
      <ReauthDeleteModal
        open={Boolean(deleteKey)}
        resource="bus_services"
        targetKey={deleteKey ?? ''}
        onClose={() => setDeleteKey(null)}
        onDeleted={() => {
          setDeleteKey(null)
          setInspectTarget(null)
          void queryClient.invalidateQueries({ queryKey: ['admin-services'] })
          void queryClient.invalidateQueries({ queryKey: ['admin-overview'] })
        }}
      />
    </AdminShell>
  )
}
