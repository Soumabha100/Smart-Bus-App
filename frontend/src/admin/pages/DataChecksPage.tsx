import { useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, Database, History, RefreshCw, X } from 'lucide-react'
import { AdminShell } from '../components/AdminShell'
import { IntegrityCheckGroup } from '../components/checks/IntegrityCheckGroup'
import { IntegrityFilterBar } from '../components/checks/IntegrityFilterBar'
import {
  IntegritySummaryCards,
  type SummaryFilterStatus,
} from '../components/checks/IntegritySummaryCards'
import { ResolutionHistory } from '../components/checks/ResolutionHistory'
import { ResolutionModal } from '../components/checks/ResolutionModal'
import {
  INTEGRITY_PAGE_VARIANTS,
  INTEGRITY_TAP_SCALE,
} from '../components/checks/integrityMotion'
import { useDataChecksSummary } from '../hooks/useDataChecks'
import type { DataCheckItem, FindingRow, ResolutionOutcomeResponse } from '../types/admin'

interface CheckTableState {
  page: number
  size: number
  statusFilter: string
}

const DEFAULT_TABLE_STATE: CheckTableState = {
  page: 0,
  size: 10,
  statusFilter: 'ALL',
}

function getEffectiveStatus(check: DataCheckItem): 'PASSED' | 'NEEDS_REVIEW' | 'NOT_APPLICABLE' {
  if (check.status === 'NOT_APPLICABLE') return 'NOT_APPLICABLE'
  if (check.status === 'PASSED' || check.count === 0) return 'PASSED'
  return 'NEEDS_REVIEW'
}

export function DataChecksPage() {
  const prefersReduced = useReducedMotion()
  const { data: report, isLoading, isFetching, isError, error, refetch } = useDataChecksSummary()

  const [searchQuery, setSearchQuery] = useState('')
  const [filterResetNonce, setFilterResetNonce] = useState(0)
  const [statusFilter, setStatusFilter] = useState<SummaryFilterStatus>('ALL')
  const [entityFilter, setEntityFilter] = useState('ALL')
  const [severityFilter, setSeverityFilter] = useState('ALL')
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const [tableStateByCheck, setTableStateByCheck] = useState<Record<string, CheckTableState>>({})

  const [historyOpen, setHistoryOpen] = useState(false)
  const [toastOutcome, setToastOutcome] = useState<ResolutionOutcomeResponse | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const [modalState, setModalState] = useState<{
    open: boolean
    mode: 'view' | 'resolve'
    checkId: string | null
    finding: FindingRow | null
  }>({
    open: false,
    mode: 'view',
    checkId: null,
    finding: null,
  })

  const entityOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const c of report?.checks ?? []) {
      map.set(c.targetResource, c.entityLabel || c.targetResource)
    }
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }))
  }, [report?.checks])

  const filteredAndSortedChecks = useMemo(() => {
    const all = [...(report?.checks ?? [])]
    // Sort unresolved issues first, then passed, then N/A
    const rank = (c: DataCheckItem) => {
      const s = getEffectiveStatus(c)
      if (s === 'NEEDS_REVIEW') return 0
      if (s === 'PASSED') return 1
      return 2
    }
    all.sort((a, b) => rank(a) - rank(b) || b.count - a.count)

    return all.filter((c) => {
      const s = getEffectiveStatus(c)
      if (statusFilter !== 'ALL' && s !== statusFilter) return false
      if (entityFilter !== 'ALL' && c.targetResource !== entityFilter) return false
      if (severityFilter !== 'ALL' && c.severity !== severityFilter) return false
      return true
    })
  }, [entityFilter, report?.checks, severityFilter, statusFilter])

  const getTableState = (checkId: string): CheckTableState =>
    tableStateByCheck[checkId] ?? DEFAULT_TABLE_STATE

  const patchTableState = (checkId: string, patch: Partial<CheckTableState>) => {
    setTableStateByCheck((prev) => ({
      ...prev,
      [checkId]: {
        ...(prev[checkId] ?? DEFAULT_TABLE_STATE),
        ...patch,
      },
    }))
  }

  const handleSearchChange = (debounced: string) => {
    setSearchQuery(debounced)
    // Reset all open check pages cleanly to page 0 when query changes
    setTableStateByCheck((prev) => {
      const next: Record<string, CheckTableState> = {}
      for (const [k, v] of Object.entries(prev)) {
        next[k] = { ...v, page: 0 }
      }
      return next
    })
  }

  const clearFilters = () => {
    setSearchQuery('')
    setFilterResetNonce((n) => n + 1)
    setStatusFilter('ALL')
    setEntityFilter('ALL')
    setSeverityFilter('ALL')
  }

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    statusFilter !== 'ALL' ||
    entityFilter !== 'ALL' ||
    severityFilter !== 'ALL'

  return (
    <AdminShell
      breadcrumb="Data Checks"
      primaryAction={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DEDCD7] bg-white px-3.5 py-2 text-xs font-bold text-[#0B2341] hover:bg-[#F5F3EF]"
          >
            <History className="w-3.5 h-3.5" />
            View History
          </button>
          <button
            type="button"
            disabled={isFetching}
            onClick={() => void refetch()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B2341] text-white text-xs font-bold disabled:opacity-65 hover:bg-[#0B2341]/92"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            {isFetching ? 'Scanning...' : 'Re-run Checks'}
          </button>
        </div>
      }
    >
      <motion.div
        initial={prefersReduced ? false : 'hidden'}
        animate="visible"
        variants={INTEGRITY_PAGE_VARIANTS}
        className="space-y-6 pb-8"
      >
        {/* Section A — Page Header */}
        <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="text-[26px] sm:text-[28px] font-bold tracking-tight text-[#000D21]">
              Data Integrity &amp; Quality
            </h1>
            <p className="text-[14px] text-[#44474E]">
              Review and maintain accurate West Bengal transit records.
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-[12.5px] text-[#44474E]">
              <span>
                Last Scan:{' '}
                <strong className="text-[#000D21]">
                  {report?.checkedAt ? new Date(report.checkedAt).toLocaleString() : isLoading ? 'Scanning...' : 'Unavailable'}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`h-2 w-2 rounded-full ${
                    isFetching
                      ? 'bg-[#FC7728] animate-pulse'
                      : isError
                        ? 'bg-[#BA1A1A]'
                        : 'bg-[#00522C]'
                  }`}
                />
                {isFetching ? 'Running read-only scan' : isError ? 'Scan Failed' : 'Live Telemetry Ready'}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-[#F5F3EF] px-2 py-0.5 text-[11.5px] font-semibold text-[#0B2341]">
                <Database className="h-3 w-3" />
                PostgreSQL (Neon)
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 lg:hidden">
            <motion.button
              type="button"
              whileTap={prefersReduced ? undefined : { scale: INTEGRITY_TAP_SCALE }}
              onClick={() => setHistoryOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#DEDCD7] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#0B2341]"
            >
              <History className="h-4 w-4" />
              View History
            </motion.button>
            <motion.button
              type="button"
              disabled={isFetching}
              whileTap={prefersReduced ? undefined : { scale: INTEGRITY_TAP_SCALE }}
              onClick={() => void refetch()}
              className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#0B2341] px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
              Re-run Checks
            </motion.button>
          </div>
        </header>

        {/* API Failure Guard — Never treat failed request as zero findings */}
        {isError && (
          <div
            role="alert"
            className="rounded-[14px] border border-[#BA1A1A]/30 bg-[#FFF8F6] p-4 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 text-[13.5px] text-[#BA1A1A]">
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
              <div>
                <strong>Unable to complete integrity scan:</strong>{' '}
                {error instanceof Error ? error.message : 'Backend telemetry endpoint failed.'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void refetch()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B2341] px-3.5 py-1.5 text-[12.5px] font-semibold text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Scan
            </button>
          </div>
        )}

        {/* Section B — Overview Statistics */}
        <IntegritySummaryCards
          report={report}
          loading={isLoading && !report}
          isError={isError}
          activeStatus={statusFilter}
          onSelectStatus={setStatusFilter}
        />

        {/* Section C — Search and Filter Toolbar */}
        <IntegrityFilterBar
          key={filterResetNonce}
          searchQuery={searchQuery}
          onSearchChange={handleSearchChange}
          statusFilter={statusFilter}
          onStatusChange={setStatusFilter}
          entityFilter={entityFilter}
          onEntityChange={setEntityFilter}
          severityFilter={severityFilter}
          onSeverityChange={setSeverityFilter}
          entityOptions={entityOptions}
          onClearFilters={clearFilters}
          hasActiveFilters={hasActiveFilters}
        />

        {/* Expandable Integrity Check Categories */}
        <section aria-label="Integrity check categories" className="space-y-3.5">
          {isLoading && !report ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-24 rounded-[14px] bg-white border border-[#E5E3DF] animate-pulse" />
              ))}
            </div>
          ) : filteredAndSortedChecks.length === 0 ? (
            <div className="rounded-[14px] border border-[#E5E3DF] bg-white p-10 text-center space-y-2">
              <p className="text-[14px] font-semibold text-[#000D21]">
                No integrity checks match the current toolbar filters.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-[13px] font-semibold text-[#0B2341] underline"
                >
                  Reset all filters
                </button>
              )}
            </div>
          ) : (
            filteredAndSortedChecks.map((check) => {
              const tState = getTableState(check.id)
              const isExpanded = Boolean(expandedIds[check.id])
              return (
                <IntegrityCheckGroup
                  key={check.id}
                  check={check}
                  expanded={isExpanded}
                  onToggleExpand={() =>
                    setExpandedIds((prev) => ({ ...prev, [check.id]: !prev[check.id] }))
                  }
                  searchQuery={searchQuery}
                  statusFilter={tState.statusFilter}
                  page={tState.page}
                  pageSize={tState.size}
                  onPageChange={(page) => patchTableState(check.id, { page })}
                  onPageSizeChange={(size) => patchTableState(check.id, { size, page: 0 })}
                  onStatusFilterChange={(nextStatus) =>
                    patchTableState(check.id, { statusFilter: nextStatus, page: 0 })
                  }
                  onViewDetails={(finding) =>
                    setModalState({
                      open: true,
                      mode: 'view',
                      checkId: check.id,
                      finding,
                    })
                  }
                  onReviewAndResolve={(finding) =>
                    setModalState({
                      open: true,
                      mode: 'resolve',
                      checkId: check.id,
                      finding,
                    })
                  }
                />
              )
            })
          )}
        </section>
      </motion.div>

      {/* Reusable 3-Step Resolution Modal & Read-Only Inspector */}
      <ResolutionModal
        open={modalState.open}
        mode={modalState.mode}
        checkId={modalState.checkId}
        finding={modalState.finding}
        onClose={() =>
          setModalState((prev) => ({
            ...prev,
            open: false,
          }))
        }
        onSwitchToResolve={() =>
          setModalState((prev) => ({
            ...prev,
            mode: 'resolve',
          }))
        }
        onOutcomeResolved={(out) => {
          setToastOutcome(out)
          if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
          toastTimerRef.current = window.setTimeout(() => setToastOutcome(null), 5500)
        }}
      />

      {/* Audited Resolution History Modal */}
      <ResolutionHistory open={historyOpen} onClose={() => setHistoryOpen(false)} />

      {/* Animated Toast Notification */}
      <AnimatePresence>
        {toastOutcome && (
          <motion.div
            key="integrity-toast"
            initial={prefersReduced ? false : { opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? undefined : { opacity: 0, y: 10, scale: 0.98 }}
            role="status"
            className="fixed bottom-5 right-5 z-50 flex max-w-md items-start gap-3 rounded-2xl border border-[#0B2341]/20 bg-white p-4 shadow-[0_14px_36px_rgba(11,35,65,0.18)]"
          >
            <CheckCircle2
              className={`h-5 w-5 shrink-0 mt-0.5 ${
                toastOutcome.verificationStatus === 'RESOLVED' ||
                toastOutcome.verificationStatus === 'VERIFIED_EXCEPTION'
                  ? 'text-[#00522C]'
                  : 'text-[#A04100]'
              }`}
            />
            <div className="min-w-0 flex-1 text-[13px]">
              <div className="font-bold text-[#000D21]">{toastOutcome.outcomeLabel}</div>
              <p className="text-[#44474E] leading-snug">{toastOutcome.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setToastOutcome(null)}
              aria-label="Dismiss notification"
              className="rounded-md p-1 text-[#44474E] hover:bg-[#F5F3EF]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </AdminShell>
  )
}
