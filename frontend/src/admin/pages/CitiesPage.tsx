import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  Building2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Link2,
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
  CityDeleteModal,
  type CityDeleteSummary,
} from '../components/CityDeleteModal'
import {
  CityFormModal,
  type CityConflictInfo,
} from '../components/CityFormModal'
import { ADMIN_EASE, ADMIN_TAP_SCALE } from '../components/adminMotionConfig'
import { copyToClipboard } from '../utils/copyToClipboard'

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const

type CitySortOption =
  | 'city_id_asc'
  | 'city_name_asc'
  | 'district_asc'
  | 'state_asc'

type MappingFilterOption = 'ALL' | 'LINKED' | 'UNMAPPED'

const CITY_SORT_MAP: Record<CitySortOption, { sortBy?: string; sortDir?: string }> = {
  city_id_asc: { sortBy: 'city_id', sortDir: 'asc' },
  city_name_asc: { sortBy: 'city_name', sortDir: 'asc' },
  district_asc: { sortBy: 'district', sortDir: 'asc' },
  state_asc: { sortBy: 'state', sortDir: 'asc' },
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
  'Cooch Behar',
  'Bankura',
  'Purulia',
  'Birbhum',
  'Malda',
]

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

export function CitiesPage() {
  const { user } = useAdminAuth()
  const queryClient = useQueryClient()
  const prefersReduced = useReducedMotion()
  const [searchParams, setSearchParams] = useSearchParams()

  const q = searchParams.get('q') ?? ''
  const districtParam = searchParams.get('district') ?? ''
  const rawMapping = searchParams.get('mapping')
  const mappingFilter: MappingFilterOption =
    rawMapping === 'LINKED' || rawMapping === 'UNMAPPED' ? rawMapping : 'ALL'
  const sortParam = (searchParams.get('sort') as CitySortOption) || 'city_id_asc'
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
    cityKey: string | null
    initialTab: 'details' | 'mappings'
  }>(() =>
    newParam
      ? { open: true, mode: 'create', cityKey: null, initialTab: 'details' }
      : editParam
        ? { open: true, mode: 'edit', cityKey: editParam, initialTab: 'details' }
        : { open: false, mode: 'create', cityKey: null, initialTab: 'details' },
  )

  const urlTrigger = `${newParam}:${editParam}`
  const [prevUrlTrigger, setPrevUrlTrigger] = useState(urlTrigger)
  if (urlTrigger !== prevUrlTrigger) {
    setPrevUrlTrigger(urlTrigger)
    if (newParam) {
      setModalState({ open: true, mode: 'create', cityKey: null, initialTab: 'details' })
    } else if (editParam) {
      setModalState({ open: true, mode: 'edit', cityKey: editParam, initialTab: 'details' })
    }
  }

  const [reloadNonce, setReloadNonce] = useState(0)
  const [deleteTarget, setDeleteTarget] = useState<CityDeleteSummary | null>(null)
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
    mapping?: MappingFilterOption
    sort?: CitySortOption
    size?: number
    page?: number
  }) => {
    const nextQ = patch.q !== undefined ? patch.q : q
    const nextDistrict = patch.district !== undefined ? patch.district : districtParam
    const nextMapping = patch.mapping !== undefined ? patch.mapping : mappingFilter
    const nextSort = patch.sort !== undefined ? patch.sort : sortParam
    const nextSize = patch.size !== undefined ? patch.size : pageSize
    const nextPage = patch.page !== undefined ? patch.page : page

    const next = new URLSearchParams()
    if (nextQ.trim()) next.set('q', nextQ)
    if (nextDistrict) next.set('district', nextDistrict)
    if (nextMapping !== 'ALL') next.set('mapping', nextMapping)
    if (nextSort !== 'city_id_asc') next.set('sort', nextSort)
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

  const sortConfig = CITY_SORT_MAP[sortParam] ?? CITY_SORT_MAP.city_id_asc
  const needsMappingScan = mappingFilter !== 'ALL'

  // Standard single-page server query
  const serverQuery = useQuery({
    queryKey: ['admin-cities', q, districtParam, sortParam, page, pageSize],
    queryFn: () =>
      adminApi.listResource('bus_cities', {
        q,
        district: districtParam || undefined,
        sortBy: sortConfig.sortBy,
        sortDir: sortConfig.sortDir,
        page,
        size: pageSize,
      }),
    enabled: !needsMappingScan,
    placeholderData: keepPreviousData,
  })

  // Filtered scan when filtering by mapping status (With Linked Stops / Without Linked Stops)
  const scanQuery = useQuery({
    queryKey: ['admin-cities-scan', q, districtParam, sortParam],
    queryFn: async () => {
      const first = await adminApi.listResource('bus_cities', {
        q,
        district: districtParam || undefined,
        sortBy: sortConfig.sortBy,
        sortDir: sortConfig.sortDir,
        page: 0,
        size: 50,
      })
      const maxPages = Math.min(first.totalPages || 1, 20)
      if (maxPages <= 1) return first.items
      const rest = await Promise.all(
        Array.from({ length: maxPages - 1 }, (_, i) =>
          adminApi.listResource('bus_cities', {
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
    enabled: needsMappingScan,
  })

  const { data: districtSeed } = useQuery({
    queryKey: ['admin-cities-district-options'],
    queryFn: () => adminApi.listResource('bus_cities', { size: 50 }),
    staleTime: 60_000,
  })

  const districtOptions = useMemo(() => {
    const set = new Set<string>(DEFAULT_WB_DISTRICTS)
    for (const c of districtSeed?.items ?? []) {
      const d = String(c.district ?? '').trim()
      if (d) set.add(d)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [districtSeed?.items])

  const viewData = useMemo(() => {
    if (!needsMappingScan) {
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
    const filtered = scanQuery.data.filter((c) => {
      const stopCount = Number(c.stop_count ?? 0)
      if (mappingFilter === 'LINKED' && stopCount <= 0) return false
      if (mappingFilter === 'UNMAPPED' && stopCount > 0) return false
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
  }, [needsMappingScan, serverQuery.data, scanQuery.data, mappingFilter, page, pageSize])

  const isLoading = needsMappingScan ? scanQuery.isLoading : serverQuery.isLoading
  const isFetching = needsMappingScan ? scanQuery.isFetching : serverQuery.isFetching
  const isError = needsMappingScan ? scanQuery.isError : serverQuery.isError
  const error = needsMappingScan ? scanQuery.error : serverQuery.error
  const refetch = needsMappingScan ? scanQuery.refetch : serverQuery.refetch

  const handleCopyId = async (cityId: string) => {
    if (await copyToClipboard(cityId)) {
      setCopiedId(cityId)
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === cityId ? null : cur))
      }, 1200)
    }
  }

  const closeFormModal = () => {
    setModalState({
      open: false,
      mode: 'create',
      cityKey: null,
      initialTab: 'details',
    })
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
    mappingFilter !== 'ALL' ||
    sortParam !== 'city_id_asc'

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
    <AdminShell breadcrumb="Cities & Mappings">
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: ADMIN_EASE }}
        className="flex flex-col gap-3.5"
      >
        {/* Page Heading + Dynamic Count + Concise Microcopy */}
        <div className="flex flex-col gap-0.5">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h1 className="text-[24px] leading-tight font-bold tracking-tight text-[#000D21]">
              Cities &amp; Mappings
            </h1>
            {viewData && (
              <span className="text-[13px] font-medium text-[#44474E] tabular-nums">
                {totalElements.toLocaleString('en-IN')}{' '}
                {totalElements === 1 ? 'city' : 'cities'}
              </span>
            )}
          </div>
          <p className="text-[13px] text-[#44474E]">
            Keep canonical cities distinct from districts and manage linked bus stops via{' '}
            <code className="font-mono text-[12px] text-[#0B2341]">bus_stop_cities</code>.
          </p>
        </div>

        {/* Cities Directory Card */}
        <section
          aria-label="Cities directory"
          className="bg-white border border-[#E5E2DC] rounded-xl shadow-[0_1px_2px_rgba(0,13,33,0.03)] flex flex-col overflow-hidden"
        >
          {/* Integrated Search & Filtering Toolbar */}
          <div className="px-4 py-3 border-b border-[#E5E2DC] flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 bg-white">
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 flex-1 min-w-0">
              {/* Search by City Name, ID, or District */}
              <div className="relative w-full sm:flex-1 sm:min-w-[220px] sm:max-w-[300px]">
                <Search
                  className="w-4 h-4 text-[#44474E]/75 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                />
                <input
                  type="search"
                  value={searchDraft}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  placeholder="Search city name, ID, or district…"
                  aria-label="Search by city name, ID, or district"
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

              {/* Mapping Status Filter */}
              <select
                aria-label="Filter by mapping status"
                value={mappingFilter}
                onChange={(e) =>
                  commitParams({
                    mapping: e.target.value as MappingFilterOption,
                    page: 0,
                  })
                }
                className="w-full sm:w-auto h-10 py-0 pl-3 pr-8 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none cursor-pointer"
              >
                <option value="ALL">All Cities</option>
                <option value="LINKED">With Linked Stops</option>
                <option value="UNMAPPED">Without Linked Stops</option>
              </select>

              {/* Server-Side Sort Selector */}
              <select
                aria-label="Sort cities"
                value={sortParam}
                onChange={(e) =>
                  commitParams({ sort: e.target.value as CitySortOption, page: 0 })
                }
                className="w-full sm:w-auto h-10 py-0 pl-3 pr-8 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none cursor-pointer"
              >
                <option value="city_id_asc">Sort: City ID (A–Z)</option>
                <option value="city_name_asc">Sort: City Name (A–Z)</option>
                <option value="district_asc">Sort: District (A–Z)</option>
                <option value="state_asc">Sort: State (A–Z)</option>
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

            {/* Single Primary Add City Button */}
            <motion.button
              type="button"
              whileTap={{ scale: ADMIN_TAP_SCALE }}
              onClick={() =>
                setModalState({
                  open: true,
                  mode: 'create',
                  cityKey: null,
                  initialTab: 'details',
                })
              }
              className="w-full sm:w-auto h-10 px-4 rounded-lg bg-[#0B2341] text-white text-[13px] font-medium hover:bg-[#0D284B] inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] focus-visible:ring-offset-1"
            >
              <Plus className="w-4 h-4" />
              <span>Add City</span>
            </motion.button>
          </div>

          {/* Error State */}
          {isError && (
            <div className="px-6 py-12 text-center">
              <div className="max-w-sm mx-auto space-y-2.5">
                <p className="text-[15px] font-semibold text-[#000D21]">
                  Could not load canonical cities
                </p>
                <p className="text-[13px] text-[#44474E]">
                  {error instanceof Error
                    ? error.message
                    : 'There was a problem fetching cities from the catalog database.'}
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
              aria-label="Loading cities"
            >
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-14 px-4 flex items-center gap-4 animate-pulse"
                >
                  <div className="w-28 h-4 bg-[#F5F3EF] rounded" />
                  <div className="w-28 h-4 bg-[#F5F3EF] rounded" />
                  <div className="w-36 h-4 bg-[#F5F3EF] rounded hidden sm:block" />
                  <div className="w-16 h-6 bg-[#F5F3EF] rounded-md hidden md:block" />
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
                  No matching cities found
                </p>
                <p className="text-[13px] text-[#44474E]">
                  Adjust your search or clear active filters to view all canonical cities.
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

          {/* Desktop Cities Table */}
          {!isLoading && !isError && viewData && viewData.items.length > 0 && (
            <>
              <div
                className={`hidden md:block overflow-x-auto max-h-[calc(100vh-256px)] overflow-y-auto admin-table-scroll transition-opacity duration-150 ${
                  isFetching ? 'opacity-70' : 'opacity-100'
                }`}
              >
                <table className="w-full text-left border-collapse min-w-[780px]">
                  <thead className="sticky top-0 z-10 bg-[#FBF9F5] border-b border-[#E5E2DC]">
                    <tr className="text-[11px] font-semibold uppercase tracking-wider text-[#44474E]">
                      <th scope="col" className="px-4 py-3 whitespace-nowrap">
                        City ID
                      </th>
                      <th scope="col" className="px-4 py-3 whitespace-nowrap">
                        City Name
                      </th>
                      <th scope="col" className="px-4 py-3 whitespace-nowrap">
                        District
                      </th>
                      <th scope="col" className="px-4 py-3 whitespace-nowrap">
                        State
                      </th>
                      <th scope="col" className="px-4 py-3 whitespace-nowrap">
                        Linked Stops
                      </th>
                      <th
                        scope="col"
                        className="sticky right-0 bg-[#FBF9F5] px-4 py-3 text-right whitespace-nowrap border-l border-[#E5E2DC]/60"
                      >
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E2DC]/80 text-[13px]">
                    {viewData.items.map((row) => {
                      const key = String(row.city_id ?? '')
                      const cityName = String(row.city_name ?? key)
                      const district = String(row.district ?? '—')
                      const stateName = String(row.state ?? 'West Bengal')
                      const stopCount = Number(row.stop_count ?? 0)
                      const copied = copiedId === key

                      return (
                        <tr
                          key={key}
                          className="group h-14 hover:bg-[#FBF9F5]/80 transition-colors duration-150"
                        >
                          {/* City ID + Copy */}
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <code
                                title={key}
                                className="font-mono text-[12px] text-[#44474E]"
                              >
                                {key}
                              </code>
                              <button
                                type="button"
                                onClick={() => void handleCopyId(key)}
                                aria-label={`Copy ${key}`}
                                title="Copy City ID"
                                className="w-6 h-6 rounded text-[#44474E]/70 hover:text-[#0B2341] hover:bg-[#F5F3EF] inline-flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                              >
                                {copied ? (
                                  <Check className="w-3.5 h-3.5 text-[#00522C]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </td>

                          {/* City Name */}
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <Building2 className="w-4 h-4 text-[#44474E]/75 shrink-0" />
                              <span className="font-medium text-[#000D21]">
                                {cityName}
                              </span>
                            </div>
                          </td>

                          {/* District */}
                          <td className="px-4 py-2.5 text-[#44474E] whitespace-nowrap">
                            {district}
                          </td>

                          {/* State */}
                          <td className="px-4 py-2.5 text-[#44474E] whitespace-nowrap">
                            {stateName}
                          </td>

                          {/* Interactive Linked Stops Count / Unmapped Indicator */}
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            {stopCount > 0 ? (
                              <motion.button
                                type="button"
                                whileTap={{ scale: ADMIN_TAP_SCALE }}
                                title={`Open Stop Mappings for ${cityName}`}
                                onClick={() =>
                                  setModalState({
                                    open: true,
                                    mode: 'edit',
                                    cityKey: key,
                                    initialTab: 'mappings',
                                  })
                                }
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#E5E2DC] bg-[#FBF9F5] text-[12px] font-semibold text-[#0B2341] hover:bg-[#F5F3EF] tabular-nums cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                              >
                                <Link2 className="w-3.5 h-3.5 text-[#0B2341]/80" />
                                <span>{stopCount}</span>
                              </motion.button>
                            ) : (
                              <motion.button
                                type="button"
                                whileTap={{ scale: ADMIN_TAP_SCALE }}
                                title={`Link stops to ${cityName}`}
                                onClick={() =>
                                  setModalState({
                                    open: true,
                                    mode: 'edit',
                                    cityKey: key,
                                    initialTab: 'mappings',
                                  })
                                }
                                className="inline-flex items-center px-2 py-0.5 rounded-md border border-[#A04100]/25 bg-[#A04100]/5 text-[12px] font-medium text-[#A04100] hover:bg-[#A04100]/10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A04100]"
                              >
                                Unmapped
                              </motion.button>
                            )}
                          </td>

                          {/* Sticky Actions */}
                          <td className="sticky right-0 bg-white group-hover:bg-[#FBF9F5] px-4 py-2.5 text-right whitespace-nowrap border-l border-[#E5E2DC]/60">
                            <div className="inline-flex items-center justify-end gap-2">
                              <motion.button
                                type="button"
                                whileTap={{ scale: ADMIN_TAP_SCALE }}
                                onClick={() =>
                                  setModalState({
                                    open: true,
                                    mode: 'edit',
                                    cityKey: key,
                                    initialTab: 'details',
                                  })
                                }
                                className="h-[34px] px-3 rounded-lg border border-[#0B2341]/25 bg-white text-[#0B2341] text-[12px] font-medium hover:bg-[#0B2341]/5 inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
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
                                      cityId: key,
                                      cityName,
                                      district,
                                      state: stateName,
                                      stopCount,
                                    })
                                  }
                                  className="h-[34px] px-3 rounded-lg border border-[#BA1A1A]/25 bg-[#BA1A1A]/[0.03] text-[#BA1A1A] text-[12px] font-medium hover:bg-[#BA1A1A]/10 inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#BA1A1A]"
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
                  const key = String(row.city_id ?? '')
                  const cityName = String(row.city_name ?? key)
                  const district = String(row.district ?? '—')
                  const stateName = String(row.state ?? 'West Bengal')
                  const stopCount = Number(row.stop_count ?? 0)

                  return (
                    <div
                      key={key}
                      className="p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-[#000D21] truncate">
                            {cityName}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setModalState({
                                open: true,
                                mode: 'edit',
                                cityKey: key,
                                initialTab: 'mappings',
                              })
                            }
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 cursor-pointer ${
                              stopCount === 0
                                ? 'bg-[#A04100]/10 text-[#A04100]'
                                : 'bg-[#F5F3EF] text-[#0B2341] border border-[#E5E2DC] tabular-nums'
                            }`}
                          >
                            {stopCount === 0
                              ? 'Unmapped'
                              : `${stopCount} ${stopCount === 1 ? 'stop' : 'stops'}`}
                          </button>
                        </div>
                        <div className="text-[12px] text-[#44474E] truncate">
                          {district} · {stateName}
                        </div>
                        <div className="font-mono text-[11px] text-[#44474E] truncate">
                          {key}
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
                              cityKey: key,
                              initialTab: 'details',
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
                                cityId: key,
                                cityName,
                                district,
                                state: stateName,
                                stopCount,
                              })
                            }
                            className="h-8 px-2.5 rounded-lg border border-[#BA1A1A]/25 bg-[#BA1A1A]/[0.03] text-[12px] font-medium text-[#BA1A1A] inline-flex items-center gap-1 cursor-pointer"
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
              <div className="px-4 py-3 border-t border-[#E5E2DC] bg-white flex flex-wrap items-center justify-between gap-3 text-[13px]">
                <div className="flex items-center gap-4 text-[#44474E]">
                  <span className="tabular-nums font-medium text-[#000D21]">
                    Showing {rangeStart.toLocaleString('en-IN')}–
                    {rangeEnd.toLocaleString('en-IN')} of{' '}
                    {totalElements.toLocaleString('en-IN')}{' '}
                    {totalElements === 1 ? 'city' : 'cities'}
                  </span>
                  <label className="inline-flex items-center gap-2">
                    <span className="hidden sm:inline">Rows per page</span>
                    <select
                      aria-label="Rows per page"
                      value={pageSize}
                      onChange={(e) =>
                        commitParams({ size: Number(e.target.value), page: 0 })
                      }
                      className="h-8 py-0 pl-2.5 pr-7 rounded-md border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none cursor-pointer"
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
                    className="w-8 h-8 rounded-md border border-[#E5E2DC] bg-white text-[#000D21] flex items-center justify-center hover:bg-[#FBF9F5] disabled:opacity-40 disabled:pointer-events-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  {pageNumbers.map((item, idx) =>
                    item === 'ellipsis' ? (
                      <span
                        key={`ell-${idx}`}
                        className="px-1.5 text-[#44474E] select-none"
                      >
                        …
                      </span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        onClick={() => commitParams({ page: item - 1 })}
                        aria-current={item === currentPage1 ? 'page' : undefined}
                        className={`w-8 h-8 rounded-md text-[13px] tabular-nums flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] ${
                          item === currentPage1
                            ? 'bg-[#0B2341] text-white font-semibold'
                            : 'border border-[#E5E2DC] bg-white text-[#000D21] font-medium hover:bg-[#FBF9F5]'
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
                    className="w-8 h-8 rounded-md border border-[#E5E2DC] bg-white text-[#000D21] flex items-center justify-center hover:bg-[#FBF9F5] disabled:opacity-40 disabled:pointer-events-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </nav>
              </div>
            </>
          )}
        </section>
      </motion.div>

      {/* Edit / Add City Modal */}
      <CityFormModal
        open={modalState.open}
        mode={modalState.mode}
        cityKey={modalState.cityKey}
        initialTab={modalState.initialTab}
        reloadNonce={reloadNonce}
        onClose={closeFormModal}
        onSaved={(info) => {
          closeFormModal()
          void queryClient.invalidateQueries({ queryKey: ['admin-cities'] })
          void queryClient.invalidateQueries({ queryKey: ['admin-cities-scan'] })
          void queryClient.invalidateQueries({ queryKey: ['admin-city-detail', info.cityId] })
          void queryClient.invalidateQueries({ queryKey: ['admin-overview'] })
          showToast(
            info.mode === 'create'
              ? `City "${info.cityName}" created`
              : `City "${info.cityName}" saved`,
            info.cityId,
          )
        }}
        onConflict={(info: CityConflictInfo) => {
          setConflict({
            open: true,
            message: info.message,
            rev: info.rev,
            state: info.state,
          })
        }}
      />

      {/* Delete City Confirmation Modal */}
      <CityDeleteModal
        open={Boolean(deleteTarget)}
        city={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={(deletedKey, deletedName) => {
          setDeleteTarget(null)
          if (modalState.cityKey === deletedKey) {
            closeFormModal()
          }
          void queryClient.invalidateQueries({ queryKey: ['admin-cities'] })
          void queryClient.invalidateQueries({ queryKey: ['admin-cities-scan'] })
          void queryClient.invalidateQueries({ queryKey: ['admin-stops'] })
          void queryClient.invalidateQueries({ queryKey: ['admin-overview'] })
          showToast(`City "${deletedName}" deleted`, deletedKey)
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
            queryKey: ['admin-city-detail', modalState.cityKey],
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
