import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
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
import { OperatorDeleteModal } from '../components/OperatorDeleteModal'
import {
  OperatorFormModal,
  type OperatorConflictInfo,
} from '../components/OperatorFormModal'
import { copyToClipboard } from '../utils/copyToClipboard'
import { ADMIN_EASE, ADMIN_SPRING, ADMIN_TAP_SCALE } from '../components/adminMotionConfig'

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const

const QUICK_FILTER_PILLS = [
  { value: '', label: 'All' },
  { value: 'Government', label: 'Government' },
  { value: 'Private', label: 'Private' },
] as const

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

function ServiceTypeBadge({ serviceType }: { serviceType: string }) {
  const isGov = serviceType.trim().toLowerCase() === 'government'
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap px-2.5 py-0.5 rounded-md text-[12px] font-medium border ${
        isGov
          ? 'bg-[#0B2341]/5 text-[#0B2341] border-[#0B2341]/15'
          : 'bg-[#F5F3EF] text-[#44474E] border-[#E5E2DC]'
      }`}
    >
      {serviceType || 'Private'}
    </span>
  )
}

export function OperatorsPage() {
  const { user } = useAdminAuth()
  const queryClient = useQueryClient()
  const prefersReduced = useReducedMotion()
  const [searchParams, setSearchParams] = useSearchParams()

  const q = searchParams.get('q') ?? ''
  const serviceTypeParam = searchParams.get('serviceType') ?? ''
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

  const [modalState, setModalState] = useState<{
    open: boolean
    mode: 'create' | 'edit'
    operatorKey: string | null
  }>({ open: false, mode: 'create', operatorKey: null })
  const [reloadNonce, setReloadNonce] = useState(0)

  const [deleteTarget, setDeleteTarget] = useState<{
    key: string
    name: string
  } | null>(null)

  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [toast, setToast] = useState<{ id: number; title: string; subtitle?: string } | null>(null)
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
    serviceType?: string
    size?: number
    page?: number
  }) => {
    const nextQ = patch.q !== undefined ? patch.q : q
    const nextType = patch.serviceType !== undefined ? patch.serviceType : serviceTypeParam
    const nextSize = patch.size !== undefined ? patch.size : pageSize
    const nextPage = patch.page !== undefined ? patch.page : page

    const next = new URLSearchParams()
    if (nextQ.trim()) next.set('q', nextQ)
    if (nextType) next.set('serviceType', nextType)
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

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['admin-operators', q, serviceTypeParam, page, pageSize],
    queryFn: () =>
      adminApi.listResource('bus_operators', {
        q,
        serviceType: serviceTypeParam || undefined,
        page,
        size: pageSize,
      }),
    placeholderData: keepPreviousData,
  })

  const handleCopyId = async (operatorId: string) => {
    if (await copyToClipboard(operatorId)) {
      setCopiedId(operatorId)
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === operatorId ? null : cur))
      }, 1200)
    }
  }

  const hasActiveFilters = Boolean(q.trim()) || Boolean(serviceTypeParam)
  const totalElements = data?.totalElements ?? 0
  const effectivePageSize = data?.size ?? pageSize
  const totalPages = Math.max(1, data?.totalPages ?? 1)
  const currentPage0 = data?.page ?? page
  const currentPage1 = currentPage0 + 1
  const rangeStart = totalElements === 0 ? 0 : currentPage0 * effectivePageSize + 1
  const rangeEnd = Math.min((currentPage0 + 1) * effectivePageSize, totalElements)
  const pageNumbers = buildPageNumbers(currentPage1, totalPages)

  const openCreateModal = () => {
    setModalState({ open: true, mode: 'create', operatorKey: null })
  }

  const openEditModal = (operatorKey: string) => {
    setModalState({ open: true, mode: 'edit', operatorKey })
  }

  return (
    <AdminShell breadcrumb="Operators">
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
              Bus Operators
            </h1>
            {data && (
              <span className="text-[13px] font-medium text-[#44474E] tabular-nums">
                {totalElements.toLocaleString('en-IN')}{' '}
                {totalElements === 1 ? 'operator' : 'operators'}
              </span>
            )}
          </div>
        </div>

        {/* Operators Directory Card */}
        <section
          aria-label="Bus Operators directory"
          className="bg-white border border-[#E5E2DC] rounded-xl shadow-[0_1px_2px_rgba(0,13,33,0.03)] flex flex-col overflow-hidden"
        >
          {/* Integrated Search & Filtering Toolbar */}
          <div className="px-4 py-3 border-b border-[#E5E2DC] flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 bg-white">
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 flex-1 min-w-0">
              {/* Search */}
              <div className="relative w-full sm:flex-1 sm:min-w-[220px] sm:max-w-[340px]">
                <Search
                  className="w-4 h-4 text-[#44474E]/75 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                />
                <input
                  type="search"
                  value={searchDraft}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  placeholder="Search operators by name or ID..."
                  aria-label="Search operators by name or ID"
                  className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#E5E2DC] bg-[#FBF9F5]/50 text-[13px] text-[#000D21] placeholder:text-[#44474E]/70 focus:bg-white focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none transition-colors"
                />
              </div>

              {/* Service Type Dropdown */}
              <select
                aria-label="Filter by service type"
                value={serviceTypeParam}
                onChange={(e) => commitParams({ serviceType: e.target.value, page: 0 })}
                className="h-10 py-0 pl-3 pr-8 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none cursor-pointer"
              >
                <option value="">All Service Types</option>
                <option value="Government">Government</option>
                <option value="Private">Private</option>
              </select>

              {/* Government / Private Quick Filter Pills */}
              <div
                role="group"
                aria-label="Quick operator type filter"
                className="hidden sm:inline-flex items-center p-0.5 rounded-lg border border-[#E5E2DC] bg-[#F5F3EF]"
              >
                {QUICK_FILTER_PILLS.map((pill) => {
                  const active = serviceTypeParam === pill.value
                  return (
                    <button
                      key={pill.label}
                      type="button"
                      onClick={() => commitParams({ serviceType: pill.value, page: 0 })}
                      className={`relative h-8 px-2.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] ${
                        active ? 'text-[#000D21]' : 'text-[#44474E] hover:text-[#000D21]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="operators-type-pill"
                          transition={prefersReduced ? { duration: 0 } : ADMIN_SPRING}
                          className="absolute inset-0 rounded-md bg-white shadow-xs"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">{pill.label}</span>
                    </button>
                  )
                })}
              </div>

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

            {/* Single Primary Add Operator Button */}
            <motion.button
              type="button"
              whileTap={{ scale: ADMIN_TAP_SCALE }}
              onClick={openCreateModal}
              className="h-10 px-4 rounded-lg bg-[#0B2341] text-white text-[13px] font-medium hover:bg-[#0D284B] inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] focus-visible:ring-offset-1"
            >
              <Plus className="w-4 h-4" />
              <span>Add Operator</span>
            </motion.button>
          </div>

          {/* Error State */}
          {isError && (
            <div className="px-6 py-12 text-center">
              <div className="max-w-sm mx-auto space-y-2.5">
                <p className="text-[15px] font-semibold text-[#000D21]">
                  Could not load bus operators
                </p>
                <p className="text-[13px] text-[#44474E]">
                  {error instanceof Error
                    ? error.message
                    : 'There was a problem fetching operators from the catalog database.'}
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
            <div className="divide-y divide-[#E5E2DC]/80" aria-busy="true" aria-label="Loading operators">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div key={idx} className="h-14 px-4 flex items-center gap-4 animate-pulse">
                  <div className="w-40 h-4 bg-[#F5F3EF] rounded" />
                  <div className="w-44 h-4 bg-[#F5F3EF] rounded" />
                  <div className="w-24 h-5 bg-[#F5F3EF] rounded hidden sm:block" />
                  <div className="ml-auto w-32 h-8 bg-[#F5F3EF] rounded-lg" />
                </div>
              ))}
            </div>
          )}

          {/* Empty State */}
          {!isLoading && !isError && data && data.items.length === 0 && (
            <div className="px-6 py-12 text-center">
              <div className="max-w-sm mx-auto space-y-2.5">
                <p className="text-[15px] font-semibold text-[#000D21]">No matching operators</p>
                <p className="text-[13px] text-[#44474E]">
                  Try adjusting your search query or service type filter.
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
                <table className="w-full border-collapse text-left table-fixed min-w-[820px]">
                  <thead className="sticky top-0 z-10 bg-[#F5F3EF] border-b border-[#E5E2DC] text-[11px] font-semibold uppercase tracking-wider text-[#44474E]">
                    <tr>
                      <th scope="col" className="py-2.5 pl-4 pr-3 w-[24%]">
                        Operator ID
                      </th>
                      <th scope="col" className="py-2.5 px-3 w-[21%]">
                        Operator Name
                      </th>
                      <th scope="col" className="py-2.5 px-3 w-[14%]">
                        Service Type
                      </th>
                      <th scope="col" className="py-2.5 px-3 w-[12%] text-right whitespace-nowrap">
                        Linked Routes
                      </th>
                      <th scope="col" className="py-2.5 px-3 w-[13%] text-right whitespace-nowrap">
                        Linked Services
                      </th>
                      <th scope="col" className="py-2.5 pl-3 pr-4 w-[184px] text-right">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E2DC]/80 text-[13px]">
                    {data.items.map((row, idx) => {
                      const key = String(row.operator_id ?? '')
                      const opName = String(row.operator_name ?? '—')
                      const svcType = String(row.service_type ?? 'Private')
                      const routeCount = Number(row.route_count ?? 0)
                      const serviceCount = Number(row.service_count ?? 0)
                      const isCopied = copiedId === key
                      const staggerDelay = idx < 12 ? idx * 0.035 : 0

                      return (
                        <motion.tr
                          key={key}
                          initial={prefersReduced ? false : { opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.2,
                            delay: staggerDelay,
                            ease: ADMIN_EASE,
                          }}
                          className="h-14 hover:bg-[#FBF9F5]/80 transition-colors duration-150"
                        >
                          <td className="py-2 pl-4 pr-3 align-middle">
                            <div className="inline-flex items-center gap-1.5 max-w-full">
                              <code
                                className="font-mono text-[12px] text-[#44474E] truncate"
                                title={key}
                              >
                                {key}
                              </code>
                              <button
                                type="button"
                                onClick={() => void handleCopyId(key)}
                                aria-label={`Copy ${key}`}
                                title={isCopied ? 'Copied' : 'Copy Operator ID'}
                                className="w-6 h-6 rounded text-[#44474E]/75 hover:text-[#0B2341] hover:bg-[#F5F3EF] flex items-center justify-center shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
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
                                      <Check className="w-3.5 h-3.5 text-[#00522C]" />
                                    </motion.span>
                                  ) : (
                                    <motion.span
                                      key="copy"
                                      initial={{ scale: 0.8, opacity: 0 }}
                                      animate={{ scale: 1, opacity: 1 }}
                                      exit={{ scale: 0.8, opacity: 0 }}
                                      transition={{ duration: 0.14 }}
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                    </motion.span>
                                  )}
                                </AnimatePresence>
                              </button>
                            </div>
                          </td>

                          <td className="py-2 px-3 align-middle">
                            <span className="font-medium text-[#000D21] truncate block" title={opName}>
                              {opName}
                            </span>
                          </td>

                          <td className="py-2 px-3 align-middle">
                            <ServiceTypeBadge serviceType={svcType} />
                          </td>

                          <td className="py-2 px-3 align-middle text-right tabular-nums">
                            {routeCount > 0 ? (
                              <button
                                type="button"
                                onClick={() => openEditModal(key)}
                                className="font-semibold text-[#0B2341] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] rounded px-1 cursor-pointer"
                              >
                                {routeCount.toLocaleString('en-IN')}
                              </button>
                            ) : (
                              <span className="text-[#44474E]">0</span>
                            )}
                          </td>

                          <td className="py-2 px-3 align-middle text-right tabular-nums">
                            {serviceCount > 0 ? (
                              <button
                                type="button"
                                onClick={() => openEditModal(key)}
                                className="font-semibold text-[#0B2341] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] rounded px-1 cursor-pointer"
                                title="Inspect dependent services"
                              >
                                {serviceCount.toLocaleString('en-IN')}
                              </button>
                            ) : (
                              <span className="text-[#44474E]">0</span>
                            )}
                          </td>

                          <td className="py-2 pl-3 pr-4 align-middle text-right">
                            <div className="inline-flex items-center justify-end gap-2">
                              <motion.button
                                type="button"
                                whileTap={{ scale: ADMIN_TAP_SCALE }}
                                onClick={() => openEditModal(key)}
                                className="h-8 px-2.5 rounded-lg border border-[#0B2341]/25 bg-white text-[12px] font-medium text-[#0B2341] hover:bg-[#0B2341]/5 inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Edit</span>
                              </motion.button>

                              {user?.role === 'OWNER' && (
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: ADMIN_TAP_SCALE }}
                                  onClick={() => setDeleteTarget({ key, name: opName })}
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
                {data.items.map((row) => {
                  const key = String(row.operator_id ?? '')
                  const opName = String(row.operator_name ?? '—')
                  const svcType = String(row.service_type ?? 'Private')
                  const routeCount = Number(row.route_count ?? 0)
                  const serviceCount = Number(row.service_count ?? 0)

                  return (
                    <div key={key} className="p-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-[#000D21] truncate">{opName}</span>
                          <ServiceTypeBadge serviceType={svcType} />
                        </div>
                        <div className="font-mono text-[11px] text-[#44474E] truncate">{key}</div>
                        <div className="text-[12px] text-[#44474E] tabular-nums">
                          {routeCount} routes · {serviceCount} services
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <motion.button
                          type="button"
                          whileTap={{ scale: ADMIN_TAP_SCALE }}
                          onClick={() => openEditModal(key)}
                          className="h-8 px-2.5 rounded-lg border border-[#0B2341]/25 bg-white text-[12px] font-medium text-[#0B2341] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </motion.button>
                        {user?.role === 'OWNER' && (
                          <motion.button
                            type="button"
                            whileTap={{ scale: ADMIN_TAP_SCALE }}
                            onClick={() => setDeleteTarget({ key, name: opName })}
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
                    {totalElements === 1 ? 'operator' : 'operators'}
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

      {/* Centered Create / Edit Operator Modal */}
      <OperatorFormModal
        open={modalState.open}
        mode={modalState.mode}
        operatorKey={modalState.operatorKey}
        reloadNonce={reloadNonce}
        onClose={() => setModalState((prev) => ({ ...prev, open: false }))}
        onSaved={(info) => {
          setModalState((prev) => ({ ...prev, open: false }))
          void queryClient.invalidateQueries({ queryKey: ['admin-operators'] })
          void queryClient.invalidateQueries({ queryKey: ['admin-operator-detail'] })
          void queryClient.invalidateQueries({ queryKey: ['admin-overview'] })
          showToast(
            info.mode === 'create' ? 'Operator created' : 'Operator updated',
            `${info.operatorName} (${info.operatorId})`,
          )
        }}
        onConflict={(info: OperatorConflictInfo) => {
          setConflict({
            open: true,
            message: info.message,
            rev: info.rev,
            state: info.state,
          })
        }}
      />

      {/* Dedicated ~460px Delete Operator Confirmation Modal */}
      <OperatorDeleteModal
        open={Boolean(deleteTarget)}
        operatorKey={deleteTarget?.key ?? null}
        operatorName={deleteTarget?.name ?? null}
        onClose={() => setDeleteTarget(null)}
        onDeleted={(_deletedKey, deletedName) => {
          setDeleteTarget(null)
          setModalState((prev) => ({ ...prev, open: false }))
          void queryClient.invalidateQueries({ queryKey: ['admin-operators'] })
          void queryClient.invalidateQueries({ queryKey: ['admin-overview'] })
          showToast('Operator deleted', deletedName)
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
            <span className="w-7 h-7 rounded-lg bg-[#15803D] text-white inline-flex items-center justify-center shrink-0 mt-0.5">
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
