import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { adminApi } from '../api/adminApi'
import { useAdminAuth } from '../auth/adminAuthHook'
import { ConflictResolveModal } from '../components/AdminDialogs'
import { AdminShell } from '../components/AdminShell'
import { RouteCreateModal } from '../components/RouteCreateModal'
import {
  RouteDeleteModal,
  type RouteDeleteSummary,
} from '../components/RouteDeleteModal'
import { RouteCorridorText, RouteDirectionBadge } from '../components/RouteDirectionBadge'
import {
  RouteEditorModal,
  type RouteConflictInfo,
} from '../components/RouteEditorModal'
import { ADMIN_EASE, ADMIN_TAP_SCALE } from '../components/adminMotionConfig'
import { copyToClipboard } from '../utils/copyToClipboard'

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const

type RouteSortOption =
  | 'route_id_asc'
  | 'number_asc'
  | 'direction_asc'
  | 'category_asc'
  | 'status_asc'
  | 'created_desc'

const ROUTE_SORT_MAP: Record<RouteSortOption, { sortBy?: string; sortDir?: string }> = {
  route_id_asc: {},
  number_asc: { sortBy: 'public_route_number', sortDir: 'asc' },
  direction_asc: { sortBy: 'direction', sortDir: 'asc' },
  category_asc: { sortBy: 'service_category', sortDir: 'asc' },
  status_asc: { sortBy: 'verification_status', sortDir: 'asc' },
  created_desc: { sortBy: 'created_at', sortDir: 'desc' },
}

function shortenId(id: string): string {
  if (!id || id.length <= 16) return id
  return `${id.slice(0, 9)}…${id.slice(-5)}`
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

export function RoutesPage() {
  const navigate = useNavigate()
  const { id: deepLinkRouteId } = useParams()
  const queryClient = useQueryClient()
  const { user } = useAdminAuth()
  const prefersReduced = useReducedMotion()
  const [searchParams, setSearchParams] = useSearchParams()

  const q = searchParams.get('q') ?? ''
  const stopIdParam = searchParams.get('stopId') ?? ''
  const sortParam = (searchParams.get('sort') as RouteSortOption) || 'route_id_asc'
  const rawSize = Number(searchParams.get('size') ?? '10')
  const pageSize = PAGE_SIZE_OPTIONS.includes(rawSize as (typeof PAGE_SIZE_OPTIONS)[number])
    ? rawSize
    : 10
  const page = Math.max(0, Number(searchParams.get('page') ?? '0') || 0)
  const newParam = searchParams.get('new') === '1'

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

  const [showCreateModal, setShowCreateModal] = useState(newParam)
  const [prevNewParam, setPrevNewParam] = useState(newParam)
  if (newParam !== prevNewParam) {
    setPrevNewParam(newParam)
    if (newParam) setShowCreateModal(true)
  }

  const [editorState, setEditorState] = useState<{
    routeId: string | null
    tab: 'details' | 'stops'
    summary?: { originName?: string; destinationName?: string } | null
  }>({ routeId: null, tab: 'details', summary: null })
  const [reloadNonce, setReloadNonce] = useState(0)
  const [deleteTarget, setDeleteTarget] = useState<RouteDeleteSummary | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [toast, setToast] = useState<{ id: number; title: string; subtitle?: string } | null>(null)
  const [conflict, setConflict] = useState<{
    open: boolean
    message: string
    rev?: number
    state?: Record<string, unknown>
  }>({ open: false, message: '' })

  const activeEditRouteId = editorState.routeId ?? deepLinkRouteId ?? null
  const isEditorOpen = Boolean(activeEditRouteId)

  const showToast = (title: string, subtitle?: string) => {
    const id = Date.now()
    setToast({ id, title, subtitle })
    window.setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur))
    }, 3500)
  }

  const commitParams = (patch: {
    q?: string
    stopId?: string
    sort?: RouteSortOption
    size?: number
    page?: number
  }) => {
    const nextQ = patch.q !== undefined ? patch.q : q
    const nextStop = patch.stopId !== undefined ? patch.stopId : stopIdParam
    const nextSort = patch.sort !== undefined ? patch.sort : sortParam
    const nextSize = patch.size !== undefined ? patch.size : pageSize
    const nextPage = patch.page !== undefined ? patch.page : page

    const next = new URLSearchParams()
    if (nextQ.trim()) next.set('q', nextQ)
    if (nextStop) next.set('stopId', nextStop)
    if (nextSort && nextSort !== 'route_id_asc') next.set('sort', nextSort)
    if (nextSize !== 10) next.set('size', String(nextSize))
    if (nextPage > 0) next.set('page', String(nextPage))
    setSearchParams(next)
  }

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

  const clearAllFilters = () => {
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current)
      searchDebounceRef.current = null
    }
    setSearchDraft('')
    setSearchParams(new URLSearchParams())
  }

  const sortConfig = ROUTE_SORT_MAP[sortParam] ?? {}

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['admin-routes', q, stopIdParam, sortParam, page, pageSize],
    queryFn: () =>
      adminApi.listResource('bus_routes', {
        q,
        stopId: stopIdParam || undefined,
        sortBy: sortConfig.sortBy,
        sortDir: sortConfig.sortDir,
        page,
        size: pageSize,
      }),
    placeholderData: keepPreviousData,
  })

  const handleCopyId = async (routeId: string) => {
    if (await copyToClipboard(routeId)) {
      setCopiedId(routeId)
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === routeId ? null : cur))
      }, 1200)
    }
  }

  const closeEditorModal = () => {
    setEditorState({ routeId: null, tab: 'details' })
    if (deepLinkRouteId) {
      const qs = searchParams.toString()
      navigate(`/admin/routes${qs ? `?${qs}` : ''}`, { replace: true })
    }
  }

  const closeCreateModal = () => {
    setShowCreateModal(false)
    if (searchParams.get('new') === '1') {
      const next = new URLSearchParams(searchParams)
      next.delete('new')
      setSearchParams(next, { replace: true })
    }
  }

  const hasActiveFilters =
    Boolean(q.trim()) || Boolean(stopIdParam) || sortParam !== 'route_id_asc'

  const totalElements = data?.totalElements ?? 0
  const effectivePageSize = data?.size ?? pageSize
  const totalPages = Math.max(1, data?.totalPages ?? 1)
  const currentPage0 = data?.page ?? page
  const currentPage1 = currentPage0 + 1
  const rangeStart = totalElements === 0 ? 0 : currentPage0 * effectivePageSize + 1
  const rangeEnd = Math.min((currentPage0 + 1) * effectivePageSize, totalElements)
  const pageNumbers = buildPageNumbers(currentPage1, totalPages)

  return (
    <AdminShell breadcrumb="Routes">
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, ease: ADMIN_EASE }}
        className="flex flex-col gap-3.5"
      >
        {/* Page Heading + Dynamic Count */}
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <h1 className="text-[24px] leading-tight font-bold tracking-tight text-[#000D21]">
              Bus Routes
            </h1>
            {data && (
              <span className="text-[13px] font-medium text-[#44474E] tabular-nums">
                {totalElements.toLocaleString('en-IN')}{' '}
                {totalElements === 1 ? 'route' : 'routes'}
              </span>
            )}
          </div>
        </div>

        {/* Routes Directory Card */}
        <section
          aria-label="Bus Routes directory"
          className="bg-white border border-[#E5E2DC] rounded-xl shadow-[0_1px_2px_rgba(0,13,33,0.03)] flex flex-col overflow-hidden"
        >
          {/* Integrated Search & Filtering Toolbar */}
          <div className="px-4 py-3 border-b border-[#E5E2DC] flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 bg-white">
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 flex-1 min-w-0">
              {/* Search */}
              <div className="relative w-full sm:flex-1 sm:min-w-[220px] sm:max-w-[380px]">
                <Search
                  className="w-4 h-4 text-[#44474E]/75 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                />
                <input
                  type="search"
                  value={searchDraft}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  placeholder="Search by route code, ID, source, destination, or via..."
                  aria-label="Search routes"
                  className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#E5E2DC] bg-[#FBF9F5]/50 text-[13px] text-[#000D21] placeholder:text-[#44474E]/70 focus:bg-white focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none transition-colors"
                />
              </div>

              {/* Server-Side Sort Selector */}
              <select
                aria-label="Sort routes"
                value={sortParam}
                onChange={(e) => commitParams({ sort: e.target.value as RouteSortOption, page: 0 })}
                className="w-full sm:w-auto h-10 py-0 pl-3 pr-8 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none cursor-pointer"
              >
                <option value="route_id_asc">Sort: Route ID (A–Z)</option>
                <option value="number_asc">Sort: Route Number (A–Z)</option>
                <option value="direction_asc">Sort: Direction</option>
                <option value="category_asc">Sort: Category</option>
                <option value="status_asc">Sort: Verification Status</option>
                <option value="created_desc">Sort: Recently Added</option>
              </select>

              {stopIdParam && (
                <span className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#EFF3F7] border border-[#0B2341]/20 text-[12px] font-medium text-[#0B2341] self-start sm:self-auto">
                  <span>Stop: {stopIdParam}</span>
                  <button
                    type="button"
                    onClick={() => commitParams({ stopId: '', page: 0 })}
                    aria-label="Remove stop filter"
                    className="hover:text-[#BA1A1A] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              )}

              {hasActiveFilters && (
                <motion.button
                  type="button"
                  whileTap={{ scale: ADMIN_TAP_SCALE }}
                  onClick={clearAllFilters}
                  className="h-9 px-2.5 rounded-lg text-[13px] font-medium text-[#A04100] hover:bg-[#A04100]/5 transition-colors cursor-pointer self-start sm:self-auto"
                >
                  Clear filters
                </motion.button>
              )}
            </div>

            {/* Single Primary Add Route Button */}
            <motion.button
              type="button"
              whileTap={{ scale: ADMIN_TAP_SCALE }}
              onClick={() => setShowCreateModal(true)}
              className="w-full sm:w-auto h-10 px-4 rounded-lg bg-[#0B2341] text-white text-[13px] font-medium hover:bg-[#0D284B] inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] focus-visible:ring-offset-1"
            >
              <Plus className="w-4 h-4" />
              <span>Add Route</span>
            </motion.button>
          </div>

          {/* Error State */}
          {isError && (
            <div className="px-6 py-12 text-center">
              <div className="max-w-sm mx-auto space-y-2.5">
                <p className="text-[15px] font-semibold text-[#000D21]">Could not load bus routes</p>
                <p className="text-[13px] text-[#44474E]">
                  {error instanceof Error
                    ? error.message
                    : 'There was a problem fetching routes from the catalog database.'}
                </p>
                <motion.button
                  type="button"
                  whileTap={{ scale: ADMIN_TAP_SCALE }}
                  onClick={() => void refetch()}
                  className="mt-1 h-9 px-4 rounded-lg bg-[#0B2341] text-white text-[13px] font-medium hover:bg-[#0D284B] cursor-pointer"
                >
                  Retry
                </motion.button>
              </div>
            </div>
          )}

          {/* Loading Skeleton */}
          {isLoading && !isError && (
            <div className="divide-y divide-[#E5E2DC]/80" aria-busy="true" aria-label="Loading routes">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div key={idx} className="h-14 px-4 flex items-center gap-4 animate-pulse">
                  <div className="w-28 h-4 bg-[#F5F3EF] rounded" />
                  <div className="w-20 h-5 bg-[#F5F3EF] rounded" />
                  <div className="w-52 h-4 bg-[#F5F3EF] rounded hidden sm:block" />
                  <div className="ml-auto w-32 h-8 bg-[#F5F3EF] rounded-lg" />
                </div>
              ))}
            </div>
          )}

          {/* Empty State */}
          {!isLoading && !isError && data && data.items.length === 0 && (
            <div className="px-6 py-12 text-center">
              <div className="max-w-sm mx-auto space-y-2.5">
                <p className="text-[15px] font-semibold text-[#000D21]">No matching bus routes</p>
                <p className="text-[13px] text-[#44474E]">
                  Try adjusting your search query or filters.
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
                className={`hidden md:block overflow-x-auto max-h-[calc(100vh-256px)] overflow-y-auto admin-table-scroll transition-opacity duration-150 ${
                  isFetching ? 'opacity-70' : 'opacity-100'
                }`}
              >
                <table className="w-full border-collapse text-left table-fixed min-w-[900px]">
                  <thead className="sticky top-0 z-10 bg-[#F5F3EF] border-b border-[#E5E2DC] text-[11px] font-semibold uppercase tracking-wider text-[#44474E]">
                    <tr>
                      <th scope="col" className="py-2.5 pl-4 pr-3 w-[17%]">
                        Route Code / ID
                      </th>
                      <th scope="col" className="py-2.5 px-3 w-[13%]">
                        Direction
                      </th>
                      <th scope="col" className="py-2.5 px-3 w-[25%]">
                        Corridor
                      </th>
                      <th scope="col" className="py-2.5 px-3 w-[12%]">
                        Category
                      </th>
                      <th scope="col" className="py-2.5 px-3 w-[11%] text-right whitespace-nowrap">
                        Total Stops
                      </th>
                      <th scope="col" className="py-2.5 px-3 w-[11%]">
                        Linked Service
                      </th>
                      <th
                        scope="col"
                        className="py-2.5 pl-3 pr-4 w-[176px] text-right sticky right-0 bg-[#F5F3EF]"
                      >
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E2DC]/80 text-[13px]">
                    {data.items.map((r, idx) => {
                      const id = String(r.route_id ?? '')
                      const routeCode = String(r.public_route_number ?? id)
                      const dir = String(r.direction ?? 'UP').trim().toUpperCase()
                      const origName = r.origin_stop_name ? String(r.origin_stop_name) : '—'
                      const destName = r.destination_stop_name ? String(r.destination_stop_name) : '—'
                      const category = r.service_category ? String(r.service_category) : '—'
                      const stopCount = Number(r.stop_count ?? 0)
                      const hasService = Boolean(r.has_service)
                      const isCopied = copiedId === id
                      const isSelected = activeEditRouteId === id
                      const staggerDelay = idx < 12 ? idx * 0.03 : 0

                      return (
                        <motion.tr
                          key={id}
                          initial={prefersReduced ? false : { opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.2,
                            delay: staggerDelay,
                            ease: ADMIN_EASE,
                          }}
                          onClick={() =>
                            setEditorState({
                              routeId: id,
                              tab: 'details',
                              summary: { originName: origName, destinationName: destName },
                            })
                          }
                          className={`h-14 transition-colors duration-150 cursor-pointer group ${
                            isSelected ? 'bg-[#F5F3EF]' : 'hover:bg-[#FBF9F5]/80'
                          }`}
                        >
                          <td className="py-2 pl-4 pr-3 align-middle">
                            <div className="font-semibold text-[#000D21] tabular-nums leading-tight truncate">
                              {routeCode}
                            </div>
                            <div
                              className="inline-flex items-center gap-1 max-w-full"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <code
                                className="font-mono text-[11px] text-[#44474E] truncate"
                                title={id}
                              >
                                {shortenId(id)}
                              </code>
                              <button
                                type="button"
                                onClick={() => void handleCopyId(id)}
                                aria-label={`Copy ${id}`}
                                title={isCopied ? 'Copied' : 'Copy Route ID'}
                                className="w-5 h-5 rounded text-[#44474E]/75 hover:text-[#0B2341] hover:bg-[#F5F3EF] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                              >
                                <AnimatePresence mode="wait" initial={false}>
                                  {isCopied ? (
                                    <motion.span
                                      key="copied"
                                      initial={{ scale: 0.8, opacity: 0 }}
                                      animate={{ scale: 1, opacity: 1 }}
                                      exit={{ scale: 0.8, opacity: 0 }}
                                      transition={{ duration: 0.14 }}
                                    >
                                      <Check className="w-3 h-3 text-[#00522C]" />
                                    </motion.span>
                                  ) : (
                                    <motion.span
                                      key="copy"
                                      initial={{ scale: 0.8, opacity: 0 }}
                                      animate={{ scale: 1, opacity: 1 }}
                                      exit={{ scale: 0.8, opacity: 0 }}
                                      transition={{ duration: 0.14 }}
                                    >
                                      <Copy className="w-3 h-3" />
                                    </motion.span>
                                  )}
                                </AnimatePresence>
                              </button>
                            </div>
                          </td>

                          <td className="py-2 px-3 align-middle">
                            <RouteDirectionBadge direction={dir} />
                          </td>

                          <td className="py-2 px-3 align-middle">
                            <RouteCorridorText
                              origin={origName}
                              destination={destName}
                              direction={dir}
                            />
                          </td>

                          <td className="py-2 px-3 align-middle text-[#44474E]">
                            <span className="block truncate" title={category}>
                              {category}
                            </span>
                          </td>

                          <td
                            className="py-2 px-3 align-middle text-right tabular-nums"
                            onClick={(e) => {
                              e.stopPropagation()
                              setEditorState({
                                routeId: id,
                                tab: 'stops',
                                summary: { originName: origName, destinationName: destName },
                              })
                            }}
                          >
                            {stopCount > 0 ? (
                              <button
                                type="button"
                                className="font-semibold text-[#000D21] hover:text-[#0B2341] hover:underline cursor-pointer"
                                title="Edit ordered stop sequence"
                              >
                                {stopCount.toLocaleString('en-IN')}
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 text-[12px] text-[#A04100] hover:underline cursor-pointer"
                                title="Stop sequence missing — click to add stops"
                              >
                                <span className="w-1.5 h-1.5 rounded-full bg-[#A04100]" />
                                <span>0</span>
                              </button>
                            )}
                          </td>

                          <td className="py-2 px-3 align-middle">
                            {hasService ? (
                              <span className="inline-flex items-center whitespace-nowrap px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#00522C]/10 text-[#00522C] border border-[#00522C]/20">
                                Linked
                              </span>
                            ) : (
                              <span className="inline-flex items-center whitespace-nowrap px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#F5F3EF] text-[#44474E] border border-[#E5E2DC]">
                                Directory only
                              </span>
                            )}
                          </td>

                          <td
                            className={`py-2 pl-3 pr-4 align-middle text-right sticky right-0 transition-colors ${
                              isSelected
                                ? 'bg-[#F5F3EF]'
                                : 'bg-white group-hover:bg-[#FBF9F5]'
                            }`}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center justify-end gap-2">
                              <motion.button
                                type="button"
                                whileTap={{ scale: ADMIN_TAP_SCALE }}
                                onClick={() =>
                            setEditorState({
                              routeId: id,
                              tab: 'details',
                              summary: { originName: origName, destinationName: destName },
                            })
                          }
                                className="h-8 px-2.5 rounded-lg border border-[#0B2341]/25 bg-white text-[12px] font-medium text-[#0B2341] hover:bg-[#0B2341]/5 inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Edit</span>
                              </motion.button>

                              {user?.role === 'OWNER' && (
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: ADMIN_TAP_SCALE }}
                                  onClick={() =>
                                    setDeleteTarget({
                                      routeId: id,
                                      routeNumber: routeCode,
                                      direction: dir,
                                      originName: origName,
                                      destinationName: destName,
                                      hasService,
                                      stopCount,
                                    })
                                  }
                                  className="h-8 px-2.5 rounded-lg border border-[#BA1A1A]/25 bg-white text-[12px] font-medium text-[#BA1A1A] hover:bg-[#BA1A1A]/5 inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#BA1A1A]"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Delete</span>
                                </motion.button>
                              )}
                            </div>
                          </td>
                        </motion.tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List */}
              <div className="md:hidden divide-y divide-[#E5E2DC]/80">
                {data.items.map((r) => {
                  const id = String(r.route_id ?? '')
                  const routeCode = String(r.public_route_number ?? id)
                  const dir = String(r.direction ?? 'UP').trim().toUpperCase()
                  const origName = r.origin_stop_name ? String(r.origin_stop_name) : '—'
                  const destName = r.destination_stop_name ? String(r.destination_stop_name) : '—'
                  const category = r.service_category ? String(r.service_category) : '—'
                  const stopCount = Number(r.stop_count ?? 0)
                  const hasService = Boolean(r.has_service)

                  return (
                    <div key={id} className="p-3.5 flex items-center justify-between gap-3">
                      <div
                        className="min-w-0 space-y-1 flex-1 cursor-pointer"
                        onClick={() => setEditorState({ routeId: id, tab: 'details' })}
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#000D21] tabular-nums">
                            {routeCode}
                          </span>
                          <RouteDirectionBadge direction={dir} />
                        </div>
                        <div className="text-[13px] text-[#000D21] truncate">
                          {origName} {dir === 'CIRCULAR' ? '⇄' : '→'} {destName}
                        </div>
                        <div className="text-[12px] text-[#44474E] tabular-nums">
                          {stopCount} stops · {category} · {hasService ? 'Linked' : 'Directory only'}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <motion.button
                          type="button"
                          whileTap={{ scale: ADMIN_TAP_SCALE }}
                          onClick={() =>
                            setEditorState({
                              routeId: id,
                              tab: 'details',
                              summary: { originName: origName, destinationName: destName },
                            })
                          }
                          className="h-8 px-2.5 rounded-lg border border-[#0B2341]/25 bg-white text-[12px] font-medium text-[#0B2341] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </motion.button>
                        {user?.role === 'OWNER' && (
                          <motion.button
                            type="button"
                            whileTap={{ scale: ADMIN_TAP_SCALE }}
                            onClick={() =>
                              setDeleteTarget({
                                routeId: id,
                                routeNumber: routeCode,
                                direction: dir,
                                originName: origName,
                                destinationName: destName,
                                hasService,
                                stopCount,
                              })
                            }
                            className="h-8 px-2.5 rounded-lg border border-[#BA1A1A]/25 bg-white text-[12px] font-medium text-[#BA1A1A] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </motion.button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Numbered Server-Side Pagination Footer */}
              <div className="px-4 py-2.5 border-t border-[#E5E2DC] bg-white flex flex-wrap items-center justify-between gap-3 text-[13px]">
                <div className="flex flex-wrap items-center gap-3 text-[#44474E]">
                  <span className="tabular-nums font-medium text-[#000D21]">
                    {rangeStart.toLocaleString('en-IN')}–{rangeEnd.toLocaleString('en-IN')} of{' '}
                    {totalElements.toLocaleString('en-IN')}{' '}
                    {totalElements === 1 ? 'route' : 'routes'}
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

      {/* Centered Create Route Modal */}
      <RouteCreateModal
        open={showCreateModal}
        onClose={closeCreateModal}
        onCreated={(routeKey, routeNumber) => {
          closeCreateModal()
          void queryClient.invalidateQueries({ queryKey: ['admin-routes'] })
          void queryClient.invalidateQueries({ queryKey: ['admin-overview'] })
          setEditorState({ routeId: routeKey, tab: 'stops' })
          showToast('Route created', `${routeNumber} (${routeKey}) — add stops below`)
        }}
      />

      {/* Centered Edit Route Modal (Route Details + Stop Sequence Tabs) */}
      <RouteEditorModal
        open={isEditorOpen}
        routeId={activeEditRouteId}
        initialTab={editorState.tab}
        rowSummary={editorState.summary ?? null}
        reloadNonce={reloadNonce}
        onClose={closeEditorModal}
        onSwitchRoute={(nextId) => {
          if (deepLinkRouteId) {
            navigate(`/admin/routes/${encodeURIComponent(nextId)}`)
          } else {
            setEditorState({ routeId: nextId, tab: 'details' })
          }
        }}
        onSaved={(message) => {
          showToast('Changes saved', message)
        }}
        onConflict={(info: RouteConflictInfo) => {
          setConflict({
            open: true,
            message: info.message,
            rev: info.rev,
            state: info.state,
          })
        }}
      />

      {/* Dedicated Delete Route Confirmation Modal */}
      <RouteDeleteModal
        open={Boolean(deleteTarget)}
        target={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={(deletedKey, label) => {
          setDeleteTarget(null)
          if (activeEditRouteId === deletedKey) {
            closeEditorModal()
          }
          void queryClient.invalidateQueries({ queryKey: ['admin-routes'] })
          void queryClient.invalidateQueries({ queryKey: ['admin-overview'] })
          showToast('Route deleted', label)
        }}
      />

      {/* Optimistic Locking Conflict Modal */}
      <ConflictResolveModal
        open={conflict.open}
        message={conflict.message}
        currentRevision={conflict.rev}
        currentState={conflict.state}
        onClose={() => setConflict({ open: false, message: '' })}
        onReloadServer={() => {
          setConflict({ open: false, message: '' })
          setReloadNonce((n) => n + 1)
        }}
      />

      {/* Animated Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            role="status"
            aria-live="polite"
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.97 }}
            transition={{ duration: 0.2, ease: ADMIN_EASE }}
            className="fixed bottom-5 right-5 z-50 w-[min(360px,calc(100vw-2rem))] rounded-xl bg-[#0B2341] text-white border border-white/15 shadow-xl px-4 py-3 flex items-start gap-3"
          >
            <span className="w-7 h-7 rounded-lg bg-[#00522C] text-white inline-flex items-center justify-center shrink-0 mt-0.5">
              <CheckCircle2 className="w-4 h-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold">{toast.title}</div>
              {toast.subtitle && (
                <div className="text-[12px] text-[#DCE4EE] truncate mt-0.5">{toast.subtitle}</div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="p-1 rounded text-white/70 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </AdminShell>
  )
}
