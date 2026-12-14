import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  MapPin,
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
import {
  StopDeleteModal,
  type StopDeleteSummary,
} from '../components/StopDeleteModal'
import {
  StopFormModal,
  type StopConflictInfo,
} from '../components/StopFormModal'
import { ADMIN_EASE, ADMIN_TAP_SCALE } from '../components/adminMotionConfig'
import { copyToClipboard } from '../utils/copyToClipboard'

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const

type StopSortOption =
  | 'stop_id_asc'
  | 'stop_name_asc'
  | 'locality_asc'
  | 'district_asc'
  | 'created_desc'

type CityFilterOption = 'ALL' | 'MAPPED' | 'UNMAPPED'
type GpsFilterOption = 'ALL' | 'AVAILABLE' | 'MISSING'

const STOP_SORT_MAP: Record<StopSortOption, { sortBy?: string; sortDir?: string }> = {
  stop_id_asc: { sortBy: 'stop_id', sortDir: 'asc' },
  stop_name_asc: { sortBy: 'stop_name', sortDir: 'asc' },
  locality_asc: { sortBy: 'locality', sortDir: 'asc' },
  district_asc: { sortBy: 'district', sortDir: 'asc' },
  created_desc: { sortBy: 'created_at', sortDir: 'desc' },
}

const DEFAULT_WB_DISTRICTS = [
  'Kolkata',
  'Howrah',
  'North 24 Parganas',
  'South 24 Parganas',
  'Hooghly',
  'Purba Bardhaman',
  'Paschim Bardhaman',
  'Nadia',
  'Murshidabad',
  'Darjeeling',
  'Jalpaiguri',
  'Purba Medinipur',
  'Paschim Medinipur',
  'Bankura',
  'Purulia',
  'Birbhum',
  'Malda',
]

function shortenId(id: string): string {
  if (!id || id.length <= 16) return id
  return `${id.slice(0, 9)}…${id.slice(-6)}`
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

function formatCoord(lat: unknown, lng: unknown): string | null {
  if (lat == null || lng == null) return null
  const latNum = Number(lat)
  const lngNum = Number(lng)
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return null
  return `${latNum.toFixed(4)}, ${lngNum.toFixed(4)}`
}

export function StopsPage() {
  const { user } = useAdminAuth()
  const queryClient = useQueryClient()
  const prefersReduced = useReducedMotion()
  const [searchParams, setSearchParams] = useSearchParams()

  const q = searchParams.get('q') ?? ''
  const districtParam = searchParams.get('district') ?? ''
  const unmappedParam = searchParams.get('unmapped') === 'true'
  const rawCityFilter = searchParams.get('cityFilter')
  const cityFilter: CityFilterOption =
    rawCityFilter === 'MAPPED' || rawCityFilter === 'UNMAPPED'
      ? rawCityFilter
      : unmappedParam
        ? 'UNMAPPED'
        : 'ALL'
  const rawGpsFilter = searchParams.get('gps')
  const gpsFilter: GpsFilterOption =
    rawGpsFilter === 'AVAILABLE' || rawGpsFilter === 'MISSING' ? rawGpsFilter : 'ALL'
  const sortParam = (searchParams.get('sort') as StopSortOption) || 'stop_id_asc'
  const rawSize = Number(searchParams.get('size') ?? '10')
  const pageSize = PAGE_SIZE_OPTIONS.includes(rawSize as (typeof PAGE_SIZE_OPTIONS)[number])
    ? rawSize
    : 10
  const page = Math.max(0, Number(searchParams.get('page') ?? '0') || 0)
  const newParam = searchParams.get('new') === '1'
  const editParam = searchParams.get('edit') ?? ''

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

  const [modalState, setModalState] = useState<{
    open: boolean
    mode: 'create' | 'edit'
    stopKey: string | null
  }>(() =>
    newParam
      ? { open: true, mode: 'create', stopKey: null }
      : editParam
        ? { open: true, mode: 'edit', stopKey: editParam }
        : { open: false, mode: 'create', stopKey: null },
  )

  const [prevUrlTrigger, setPrevUrlTrigger] = useState(`${newParam}:${editParam}`)
  const urlTrigger = `${newParam}:${editParam}`
  if (urlTrigger !== prevUrlTrigger) {
    setPrevUrlTrigger(urlTrigger)
    if (newParam) {
      setModalState({ open: true, mode: 'create', stopKey: null })
    } else if (editParam) {
      setModalState({ open: true, mode: 'edit', stopKey: editParam })
    }
  }

  const [reloadNonce, setReloadNonce] = useState(0)
  const [deleteTarget, setDeleteTarget] = useState<StopDeleteSummary | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [toast, setToast] = useState<{ id: number; title: string; subtitle?: string } | null>(
    null,
  )
  const [conflict, setConflict] = useState<{
    open: boolean
    message: string
    rev?: number
    state?: Record<string, unknown>
  }>({ open: false, message: '' })

  const showToast = (title: string, subtitle?: string) => {
    const id = Date.now()
    setToast({ id, title, subtitle })
    window.setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur))
    }, 3500)
  }

  const commitParams = (patch: {
    q?: string
    district?: string
    cityFilter?: CityFilterOption
    gps?: GpsFilterOption
    sort?: StopSortOption
    size?: number
    page?: number
  }) => {
    const nextQ = patch.q !== undefined ? patch.q : q
    const nextDistrict = patch.district !== undefined ? patch.district : districtParam
    const nextCity = patch.cityFilter !== undefined ? patch.cityFilter : cityFilter
    const nextGps = patch.gps !== undefined ? patch.gps : gpsFilter
    const nextSort = patch.sort !== undefined ? patch.sort : sortParam
    const nextSize = patch.size !== undefined ? patch.size : pageSize
    const nextPage = patch.page !== undefined ? patch.page : page

    const next = new URLSearchParams()
    if (nextQ.trim()) next.set('q', nextQ)
    if (nextDistrict) next.set('district', nextDistrict)
    if (nextCity !== 'ALL') next.set('cityFilter', nextCity)
    if (nextGps !== 'ALL') next.set('gps', nextGps)
    if (nextSort !== 'stop_id_asc') next.set('sort', nextSort)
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

  const sortConfig = STOP_SORT_MAP[sortParam] ?? STOP_SORT_MAP.stop_id_asc
  const needsClientAttributeFilter = cityFilter !== 'ALL' || gpsFilter !== 'ALL'

  // Standard single-page server query (used whenever no client-only attribute filter is active)
  const serverQuery = useQuery({
    queryKey: ['admin-stops', q, districtParam, sortParam, page, pageSize],
    queryFn: () =>
      adminApi.listResource('bus_stops', {
        q,
        district: districtParam || undefined,
        sortBy: sortConfig.sortBy,
        sortDir: sortConfig.sortDir,
        page,
        size: pageSize,
      }),
    enabled: !needsClientAttributeFilter,
    placeholderData: keepPreviousData,
  })

  // Filtered scan query (activated only when filtering by City Mappings or GPS Availability,
  // since the Spring Boot queryStops endpoint currently filters on q and district)
  const scanQuery = useQuery({
    queryKey: ['admin-stops-scan', q, districtParam, sortParam],
    queryFn: async () => {
      const first = await adminApi.listResource('bus_stops', {
        q,
        district: districtParam || undefined,
        sortBy: sortConfig.sortBy,
        sortDir: sortConfig.sortDir,
        page: 0,
        size: 50,
      })
      const maxPages = Math.min(first.totalPages || 1, 40)
      if (maxPages <= 1) return first.items
      const rest = await Promise.all(
        Array.from({ length: maxPages - 1 }, (_, i) =>
          adminApi.listResource('bus_stops', {
            q,
            district: districtParam || undefined,
            sortBy: sortConfig.sortBy,
            sortDir: sortConfig.sortDir,
            page: i + 1,
            size: 50,
          }),
        ),
      )
      return [...first.items, ...rest.flatMap((r) => r.items)]
    },
    enabled: needsClientAttributeFilter,
  })

  const { data: citiesData } = useQuery({
    queryKey: ['admin-cities-filter-options'],
    queryFn: () => adminApi.listResource('bus_cities', { size: 50 }),
    staleTime: 60_000,
  })

  const districtOptions = useMemo(() => {
    const set = new Set<string>(DEFAULT_WB_DISTRICTS)
    for (const c of citiesData?.items ?? []) {
      const d = String(c.district ?? '').trim()
      if (d) set.add(d)
    }
    for (const s of serverQuery.data?.items ?? []) {
      const d = String(s.district ?? '').trim()
      if (d) set.add(d)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [citiesData?.items, serverQuery.data?.items])

  const viewData = useMemo(() => {
    if (!needsClientAttributeFilter) {
      const d = serverQuery.data
      if (!d) return null
      return {
        items: d.items,
        totalElements: d.totalElements,
        page: d.page,
        size: d.size,
        totalPages: Math.max(1, d.totalPages || 1),
      }
    }

    if (!scanQuery.data) return null
    const filtered = scanQuery.data.filter((s) => {
      const cityCount = Number(s.city_count ?? 0)
      if (cityFilter === 'MAPPED' && cityCount <= 0) return false
      if (cityFilter === 'UNMAPPED' && cityCount > 0) return false

      const hasGps = formatCoord(s.latitude, s.longitude) !== null
      if (gpsFilter === 'AVAILABLE' && !hasGps) return false
      if (gpsFilter === 'MISSING' && hasGps) return false
      return true
    })

    const totalElements = filtered.length
    const totalPages = Math.max(1, Math.ceil(totalElements / pageSize))
    const safePage = Math.min(page, totalPages - 1)
    const start = safePage * pageSize
    return {
      items: filtered.slice(start, start + pageSize),
      totalElements,
      page: safePage,
      size: pageSize,
      totalPages,
    }
  }, [
    needsClientAttributeFilter,
    serverQuery.data,
    scanQuery.data,
    cityFilter,
    gpsFilter,
    page,
    pageSize,
  ])

  const isLoading = needsClientAttributeFilter ? scanQuery.isLoading : serverQuery.isLoading
  const isFetching = needsClientAttributeFilter ? scanQuery.isFetching : serverQuery.isFetching
  const isError = needsClientAttributeFilter ? scanQuery.isError : serverQuery.isError
  const error = needsClientAttributeFilter ? scanQuery.error : serverQuery.error
  const refetch = needsClientAttributeFilter ? scanQuery.refetch : serverQuery.refetch

  const handleCopyId = async (stopId: string) => {
    if (await copyToClipboard(stopId)) {
      setCopiedId(stopId)
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === stopId ? null : cur))
      }, 1200)
    }
  }

  const closeFormModal = () => {
    setModalState({ open: false, mode: 'create', stopKey: null })
    if (searchParams.get('new') === '1' || searchParams.get('edit')) {
      const next = new URLSearchParams(searchParams)
      next.delete('new')
      next.delete('edit')
      setSearchParams(next, { replace: true })
    }
  }

  const hasActiveFilters =
    Boolean(q.trim()) ||
    Boolean(districtParam) ||
    cityFilter !== 'ALL' ||
    gpsFilter !== 'ALL' ||
    sortParam !== 'stop_id_asc'

  const totalElements = viewData?.totalElements ?? 0
  const effectivePageSize = viewData?.size ?? pageSize
  const totalPages = Math.max(1, viewData?.totalPages ?? 1)
  const currentPage0 = viewData?.page ?? page
  const currentPage1 = currentPage0 + 1
  const rangeStart = totalElements === 0 ? 0 : currentPage0 * effectivePageSize + 1
  const rangeEnd = Math.min((currentPage0 + 1) * effectivePageSize, totalElements)
  const pageNumbers = buildPageNumbers(currentPage1, totalPages)

  const isOwner = user?.role === 'OWNER'

  return (
    <AdminShell breadcrumb="Stops">
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: ADMIN_EASE }}
        className="flex flex-col gap-3.5"
      >
        {/* Page Heading + Dynamic Count */}
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <h1 className="text-[24px] leading-tight font-bold tracking-tight text-[#000D21]">
              Bus Stops &amp; Terminals
            </h1>
            {viewData && (
              <span className="text-[13px] font-medium text-[#44474E] tabular-nums">
                {totalElements.toLocaleString('en-IN')}{' '}
                {totalElements === 1 ? 'stop' : 'stops'}
              </span>
            )}
          </div>
        </div>

        {/* Stops Directory Card */}
        <section
          aria-label="Bus Stops directory"
          className="bg-white border border-[#E5E2DC] rounded-xl shadow-[0_1px_2px_rgba(0,13,33,0.03)] flex flex-col overflow-hidden"
        >
          {/* Integrated Search & Filtering Toolbar */}
          <div className="px-4 py-3 border-b border-[#E5E2DC] flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 bg-white">
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 flex-1 min-w-0">
              {/* Search by Stop Name, ID, Locality, or District */}
              <div className="relative w-full sm:flex-1 sm:min-w-[220px] sm:max-w-[300px]">
                <Search
                  className="w-4 h-4 text-[#44474E]/75 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                />
                <input
                  type="search"
                  value={searchDraft}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  placeholder="Search name, ID, locality or district…"
                  aria-label="Search stops by name, ID, locality, or district"
                  className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#E5E2DC] bg-[#FBF9F5]/50 text-[13px] text-[#000D21] placeholder:text-[#44474E]/70 focus:bg-white focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none transition-colors"
                />
              </div>

              {/* District Filter */}
              <select
                aria-label="Filter by district"
                value={districtParam}
                onChange={(e) => commitParams({ district: e.target.value, page: 0 })}
                className="w-full sm:w-auto h-10 py-0 pl-3 pr-8 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none cursor-pointer"
              >
                <option value="">All Districts</option>
                {districtOptions.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>

              {/* City Mapping Filter */}
              <select
                aria-label="Filter by city mapping"
                value={cityFilter}
                onChange={(e) =>
                  commitParams({ cityFilter: e.target.value as CityFilterOption, page: 0 })
                }
                className="w-full sm:w-auto h-10 py-0 pl-3 pr-8 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none cursor-pointer"
              >
                <option value="ALL">All City Mappings</option>
                <option value="MAPPED">Mapped (1+)</option>
                <option value="UNMAPPED">Unmapped (0)</option>
              </select>

              {/* GPS Availability Filter */}
              <select
                aria-label="Filter by GPS availability"
                value={gpsFilter}
                onChange={(e) =>
                  commitParams({ gps: e.target.value as GpsFilterOption, page: 0 })
                }
                className="w-full sm:w-auto h-10 py-0 pl-3 pr-8 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none cursor-pointer"
              >
                <option value="ALL">All GPS</option>
                <option value="AVAILABLE">GPS Verified</option>
                <option value="MISSING">Missing GPS</option>
              </select>

              {/* Sort Selector */}
              <select
                aria-label="Sort stops"
                value={sortParam}
                onChange={(e) =>
                  commitParams({ sort: e.target.value as StopSortOption, page: 0 })
                }
                className="w-full sm:w-auto h-10 py-0 pl-3 pr-8 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none cursor-pointer"
              >
                <option value="stop_id_asc">Sort: Stop ID (A–Z)</option>
                <option value="stop_name_asc">Sort: Stop Name (A–Z)</option>
                <option value="locality_asc">Sort: Locality (A–Z)</option>
                <option value="district_asc">Sort: District (A–Z)</option>
                <option value="created_desc">Sort: Recently Added</option>
              </select>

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

            {/* Single Primary Add Stop Button */}
            <motion.button
              type="button"
              whileTap={{ scale: ADMIN_TAP_SCALE }}
              onClick={() =>
                setModalState({ open: true, mode: 'create', stopKey: null })
              }
              className="w-full sm:w-auto h-10 px-4 rounded-lg bg-[#0B2341] text-white text-[13px] font-medium hover:bg-[#0D284B] inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] focus-visible:ring-offset-1"
            >
              <Plus className="w-4 h-4" />
              <span>Add Stop</span>
            </motion.button>
          </div>

          {/* Error State */}
          {isError && (
            <div className="px-6 py-12 text-center">
              <div className="max-w-sm mx-auto space-y-2.5">
                <p className="text-[15px] font-semibold text-[#000D21]">
                  Could not load bus stops
                </p>
                <p className="text-[13px] text-[#44474E]">
                  {error instanceof Error
                    ? error.message
                    : 'There was a problem fetching stops from the catalog database.'}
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
            <div
              className="divide-y divide-[#E5E2DC]/80"
              aria-busy="true"
              aria-label="Loading stops"
            >
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-14 px-4 flex items-center gap-4 animate-pulse"
                >
                  <div className="w-36 h-4 bg-[#F5F3EF] rounded" />
                  <div className="w-32 h-4 bg-[#F5F3EF] rounded" />
                  <div className="w-36 h-4 bg-[#F5F3EF] rounded hidden sm:block" />
                  <div className="w-28 h-4 bg-[#F5F3EF] rounded hidden lg:block" />
                  <div className="ml-auto w-32 h-8 bg-[#F5F3EF] rounded-lg" />
                </div>
              ))}
            </div>
          )}

          {/* Empty State */}
          {!isLoading && !isError && viewData && viewData.items.length === 0 && (
            <div className="px-6 py-12 text-center">
              <div className="max-w-sm mx-auto space-y-2.5">
                <p className="text-[15px] font-semibold text-[#000D21]">
                  No matching bus stops
                </p>
                <p className="text-[13px] text-[#44474E]">
                  Try adjusting your search query, district, city mapping, or GPS filter.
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

          {/* Desktop Data Table */}
          {!isLoading && !isError && viewData && viewData.items.length > 0 && (
            <>
              <div
                className={`hidden md:block overflow-x-auto max-h-[calc(100vh-256px)] overflow-y-auto admin-table-scroll transition-opacity duration-150 ${
                  isFetching ? 'opacity-70' : 'opacity-100'
                }`}
              >
                <table className="w-full border-collapse text-left table-fixed min-w-[880px]">
                  <thead className="sticky top-0 z-10 bg-[#F5F3EF] border-b border-[#E5E2DC] text-[11px] font-semibold uppercase tracking-wider text-[#44474E]">
                    <tr>
                      <th scope="col" className="py-2.5 pl-4 pr-3 w-[19%]">
                        Stop ID
                      </th>
                      <th scope="col" className="py-2.5 px-3 w-[20%]">
                        Stop Name
                      </th>
                      <th scope="col" className="py-2.5 px-3 w-[19%]">
                        Locality &amp; District
                      </th>
                      <th scope="col" className="py-2.5 px-3 w-[19%]">
                        GPS Coordinates
                      </th>
                      <th scope="col" className="py-2.5 px-3 w-[12%]">
                        Mapped Cities
                      </th>
                      <th
                        scope="col"
                        className="py-2.5 pl-3 pr-4 w-[184px] text-right sticky right-0 bg-[#F5F3EF]"
                      >
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E2DC]/80 text-[13px]">
                    {viewData.items.map((row) => {
                      const key = String(row.stop_id ?? '')
                      const stopName = String(row.stop_name ?? key)
                      const locality = String(row.locality ?? '—')
                      const district = String(row.district ?? '—')
                      const coordStr = formatCoord(row.latitude, row.longitude)
                      const cityCount = Number(row.city_count ?? 0)
                      const copied = copiedId === key

                      return (
                        <tr
                          key={key}
                          className="h-14 hover:bg-[#FBF9F5]/80 transition-colors duration-150 group"
                        >
                          {/* Stop ID + Copy */}
                          <td className="py-2 pl-4 pr-3 align-middle">
                            <div className="inline-flex items-center gap-1.5 max-w-full">
                              <code
                                className="font-mono text-[12px] text-[#44474E] truncate"
                                title={key}
                              >
                                {shortenId(key)}
                              </code>
                              <button
                                type="button"
                                onClick={() => void handleCopyId(key)}
                                aria-label={`Copy ${key}`}
                                title="Copy Stop ID"
                                className="w-6 h-6 rounded text-[#44474E]/70 hover:text-[#0B2341] hover:bg-[#F5F3EF] flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                              >
                                {copied ? (
                                  <Check className="w-3.5 h-3.5 text-[#00522C]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </td>

                          {/* Stop Name */}
                          <td className="py-2 px-3 align-middle">
                            <div className="flex items-center gap-2 min-w-0">
                              <MapPin className="w-3.5 h-3.5 text-[#44474E]/70 shrink-0" />
                              <span
                                className="font-medium text-[#000D21] truncate"
                                title={stopName}
                              >
                                {stopName}
                              </span>
                            </div>
                          </td>

                          {/* Locality & District */}
                          <td className="py-2 px-3 align-middle">
                            <div
                              className="font-medium text-[#000D21] leading-tight truncate"
                              title={locality}
                            >
                              {locality}
                            </div>
                            <div
                              className="text-[12px] text-[#44474E] truncate"
                              title={district}
                            >
                              {district}
                            </div>
                          </td>

                          {/* GPS Coordinates */}
                          <td className="py-2 px-3 align-middle">
                            {coordStr ? (
                              <div className="inline-flex items-center gap-1.5 font-mono text-[12px] text-[#44474E] tabular-nums">
                                <MapPin className="w-3.5 h-3.5 text-[#0B2341]/60 shrink-0" />
                                <span>{coordStr}</span>
                              </div>
                            ) : (
                              <span className="text-[12px] text-[#44474E]/70">—</span>
                            )}
                          </td>

                          {/* Mapped Cities */}
                          <td className="py-2 px-3 align-middle">
                            {cityCount > 0 ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[12px] font-semibold tabular-nums bg-[#F5F3EF] text-[#000D21] border border-[#E5E2DC]">
                                {cityCount}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#A04100]/10 text-[#A04100] border border-[#A04100]/20">
                                Unmapped
                              </span>
                            )}
                          </td>

                          {/* Labelled Edit & Delete Actions */}
                          <td className="py-2 pl-3 pr-4 align-middle text-right sticky right-0 bg-white group-hover:bg-[#FBF9F5]">
                            <div className="inline-flex items-center justify-end gap-2">
                              <motion.button
                                type="button"
                                whileTap={{ scale: ADMIN_TAP_SCALE }}
                                onClick={() =>
                                  setModalState({
                                    open: true,
                                    mode: 'edit',
                                    stopKey: key,
                                  })
                                }
                                className="h-8 px-2.5 rounded-lg border border-[#0B2341]/25 bg-white text-[12px] font-medium text-[#0B2341] hover:bg-[#0B2341]/5 inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Edit</span>
                              </motion.button>

                              {isOwner && (
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: ADMIN_TAP_SCALE }}
                                  onClick={() =>
                                    setDeleteTarget({
                                      stopId: key,
                                      stopName,
                                      locality,
                                      district,
                                      cityCount,
                                    })
                                  }
                                  className="h-8 px-2.5 rounded-lg border border-[#BA1A1A]/25 bg-white text-[12px] font-medium text-[#BA1A1A] hover:bg-[#BA1A1A]/5 inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#BA1A1A]"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Delete</span>
                                </motion.button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List */}
              <div className="md:hidden divide-y divide-[#E5E2DC]/80">
                {viewData.items.map((row) => {
                  const key = String(row.stop_id ?? '')
                  const stopName = String(row.stop_name ?? key)
                  const locality = String(row.locality ?? '—')
                  const district = String(row.district ?? '—')
                  const coordStr = formatCoord(row.latitude, row.longitude)
                  const cityCount = Number(row.city_count ?? 0)

                  return (
                    <div
                      key={key}
                      className="p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-[#000D21] truncate">
                            {stopName}
                          </span>
                          {cityCount === 0 ? (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#A04100]/10 text-[#A04100] shrink-0">
                              Unmapped
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#F5F3EF] text-[#000D21] border border-[#E5E2DC] tabular-nums shrink-0">
                              {cityCount} {cityCount === 1 ? 'city' : 'cities'}
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] text-[#44474E] truncate">
                          {locality} · {district}
                        </div>
                        <div className="font-mono text-[11px] text-[#44474E] tabular-nums">
                          {coordStr ?? '—'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <motion.button
                          type="button"
                          whileTap={{ scale: ADMIN_TAP_SCALE }}
                          onClick={() =>
                            setModalState({
                              open: true,
                              mode: 'edit',
                              stopKey: key,
                            })
                          }
                          className="h-8 px-2.5 rounded-lg border border-[#0B2341]/25 bg-white text-[12px] font-medium text-[#0B2341] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </motion.button>
                        {isOwner && (
                          <motion.button
                            type="button"
                            whileTap={{ scale: ADMIN_TAP_SCALE }}
                            onClick={() =>
                              setDeleteTarget({
                                stopId: key,
                                stopName,
                                locality,
                                district,
                                cityCount,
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

              {/* Numbered Pagination Footer */}
              <div className="px-4 py-2.5 border-t border-[#E5E2DC] bg-white flex flex-wrap items-center justify-between gap-3 text-[13px]">
                <div className="flex items-center gap-3 text-[#44474E]">
                  <span className="tabular-nums font-medium text-[#000D21]">
                    Showing {rangeStart.toLocaleString('en-IN')}–
                    {rangeEnd.toLocaleString('en-IN')} of{' '}
                    {totalElements.toLocaleString('en-IN')} stops
                  </span>
                  <label className="flex items-center gap-1.5">
                    <span className="hidden sm:inline">Rows per page</span>
                    <select
                      aria-label="Rows per page"
                      value={pageSize}
                      onChange={(e) =>
                        commitParams({ size: Number(e.target.value), page: 0 })
                      }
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
                  <button
                    type="button"
                    disabled={currentPage0 <= 0}
                    onClick={() => commitParams({ page: currentPage0 - 1 })}
                    aria-label="Previous page"
                    className="w-8 h-8 rounded-lg border border-[#E5E2DC] bg-white text-[#000D21] flex items-center justify-center hover:bg-[#FBF9F5] disabled:opacity-40 disabled:pointer-events-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  {pageNumbers.map((item, idx) =>
                    item === 'ellipsis' ? (
                      <span
                        key={`ell-${idx}`}
                        className="w-8 h-8 flex items-center justify-center text-[#44474E] select-none"
                      >
                        …
                      </span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        onClick={() => commitParams({ page: item - 1 })}
                        aria-current={item === currentPage1 ? 'page' : undefined}
                        className={`w-8 h-8 rounded-lg text-[13px] font-medium tabular-nums flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] ${
                          item === currentPage1
                            ? 'bg-[#0B2341] text-white'
                            : 'border border-[#E5E2DC] bg-white text-[#000D21] hover:bg-[#FBF9F5]'
                        }`}
                      >
                        {item}
                      </button>
                    ),
                  )}

                  <button
                    type="button"
                    disabled={currentPage0 + 1 >= totalPages}
                    onClick={() => commitParams({ page: currentPage0 + 1 })}
                    aria-label="Next page"
                    className="w-8 h-8 rounded-lg border border-[#E5E2DC] bg-white text-[#000D21] flex items-center justify-center hover:bg-[#FBF9F5] disabled:opacity-40 disabled:pointer-events-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </nav>
              </div>
            </>
          )}
        </section>
      </motion.div>

      {/* Edit / Add Stop Modal */}
      <StopFormModal
        open={modalState.open}
        mode={modalState.mode}
        stopKey={modalState.stopKey}
        reloadNonce={reloadNonce}
        visibleStops={viewData?.items ?? []}
        onClose={closeFormModal}
        onSaved={(info) => {
          closeFormModal()
          void queryClient.invalidateQueries({ queryKey: ['admin-stops'] })
          void queryClient.invalidateQueries({ queryKey: ['admin-stops-scan'] })
          void queryClient.invalidateQueries({ queryKey: ['admin-stop-detail', info.stopId] })
          void queryClient.invalidateQueries({ queryKey: ['admin-overview'] })
          showToast(
            info.mode === 'create'
              ? `Stop "${info.stopName}" created`
              : `Stop "${info.stopName}" saved`,
            info.stopId,
          )
        }}
        onConflict={(info: StopConflictInfo) => {
          setConflict({
            open: true,
            message: info.message,
            rev: info.rev,
            state: info.state,
          })
        }}
      />

      {/* Delete Stop Confirmation Modal */}
      <StopDeleteModal
        open={Boolean(deleteTarget)}
        stop={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={(deletedKey, deletedName) => {
          setDeleteTarget(null)
          if (modalState.stopKey === deletedKey) {
            closeFormModal()
          }
          void queryClient.invalidateQueries({ queryKey: ['admin-stops'] })
          void queryClient.invalidateQueries({ queryKey: ['admin-stops-scan'] })
          void queryClient.invalidateQueries({ queryKey: ['admin-overview'] })
          showToast(`Stop "${deletedName}" deleted`, deletedKey)
        }}
      />

      {/* Revision Conflict Dialog */}
      <ConflictResolveModal
        open={conflict.open}
        message={conflict.message}
        currentRevision={conflict.rev}
        currentState={conflict.state}
        onClose={() => setConflict({ open: false, message: '' })}
        onReloadServer={() => {
          setConflict({ open: false, message: '' })
          setReloadNonce((n) => n + 1)
          void queryClient.invalidateQueries({
            queryKey: ['admin-stop-detail', modalState.stopKey],
          })
        }}
      />

      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={prefersReduced ? false : { opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.2, ease: ADMIN_EASE }}
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-[60] max-w-sm rounded-xl border border-[#E5E2DC] bg-white px-4 py-3 shadow-lg flex items-start gap-2.5"
          >
            <CheckCircle2 className="w-4 h-4 text-[#00522C] shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-[#000D21]">{toast.title}</p>
              {toast.subtitle && (
                <p className="text-[11px] font-mono text-[#44474E] truncate">
                  {toast.subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="text-[#44474E] hover:text-[#000D21] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </AdminShell>
  )
}
