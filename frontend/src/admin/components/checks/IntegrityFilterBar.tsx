import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { RotateCcw, Search, X } from 'lucide-react'
import type { SummaryFilterStatus } from './IntegritySummaryCards'
import { INTEGRITY_SPRING, INTEGRITY_TAP_SCALE } from './integrityMotion'

interface IntegrityFilterBarProps {
  searchQuery: string
  onSearchChange: (debouncedValue: string) => void
  statusFilter: SummaryFilterStatus
  onStatusChange: (status: SummaryFilterStatus) => void
  entityFilter: string
  onEntityChange: (entity: string) => void
  severityFilter: string
  onSeverityChange: (severity: string) => void
  entityOptions: Array<{ value: string; label: string }>
  onClearFilters: () => void
  hasActiveFilters: boolean
}

const STATUS_TABS: Array<{ id: SummaryFilterStatus; label: string }> = [
  { id: 'ALL', label: 'All Checks' },
  { id: 'NEEDS_REVIEW', label: 'Needs Review' },
  { id: 'PASSED', label: 'Passed' },
  { id: 'NOT_APPLICABLE', label: 'Not Applicable' },
]

export function IntegrityFilterBar({
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusChange,
  entityFilter,
  onEntityChange,
  severityFilter,
  onSeverityChange,
  entityOptions,
  onClearFilters,
  hasActiveFilters,
}: IntegrityFilterBarProps) {
  const prefersReduced = useReducedMotion()
  const [draftSearch, setDraftSearch] = useState(searchQuery)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (draftSearch !== searchQuery) {
        onSearchChange(draftSearch)
      }
    }, 260)
    return () => window.clearTimeout(timer)
  }, [draftSearch, onSearchChange, searchQuery])

  return (
    <div className="rounded-[14px] border border-[#E5E3DF] bg-white p-3.5 shadow-[0_1px_2px_rgba(11,35,65,0.04)] space-y-3">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        {/* Search input */}
        <div className="relative flex-1 min-w-0">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#44474E]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={draftSearch}
            onChange={(e) => setDraftSearch(e.target.value)}
            placeholder="Search checks or filter findings by record name / ID (e.g. RT_S12, Kasba, STP_)..."
            aria-label="Search integrity checks and findings"
            className="h-[42px] w-full rounded-[10px] border border-[#DEDCD7] bg-[#FBF9F5] pl-10 pr-9 text-[13.5px] text-[#000D21] placeholder:text-[#44474E]/65 transition-colors focus:border-[#0B2341] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B2341]/12"
          />
          {draftSearch && (
            <button
              type="button"
              onClick={() => {
                setDraftSearch('')
                onSearchChange('')
              }}
              aria-label="Clear search query"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#44474E] hover:bg-[#F5F3EF] hover:text-[#000D21]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Entity + Severity Dropdowns */}
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={entityFilter}
            onChange={(e) => onEntityChange(e.target.value)}
            aria-label="Filter by entity type"
            className="h-[42px] rounded-[10px] border border-[#DEDCD7] bg-[#FBF9F5] px-3 text-[13px] font-medium text-[#000D21] focus:border-[#0B2341] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B2341]/12"
          >
            <option value="ALL">All Entities</option>
            {entityOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            value={severityFilter}
            onChange={(e) => onSeverityChange(e.target.value)}
            aria-label="Filter by severity"
            className="h-[42px] rounded-[10px] border border-[#DEDCD7] bg-[#FBF9F5] px-3 text-[13px] font-medium text-[#000D21] focus:border-[#0B2341] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B2341]/12"
          >
            <option value="ALL">All Severities</option>
            <option value="WARN">Warning</option>
            <option value="INFO">Info</option>
            <option value="OK">Healthy / Passed</option>
          </select>

          {hasActiveFilters && (
            <motion.button
              type="button"
              whileTap={prefersReduced ? undefined : { scale: INTEGRITY_TAP_SCALE }}
              onClick={() => {
                setDraftSearch('')
                onClearFilters()
              }}
              className="inline-flex h-[42px] items-center gap-1.5 rounded-[10px] border border-[#DEDCD7] bg-white px-3 text-[13px] font-medium text-[#0B2341] hover:bg-[#F5F3EF]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear Filters
            </motion.button>
          )}
        </div>
      </div>

      {/* Status Segmented Tabs with shared layoutId indicator */}
      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#F0EEEA]">
        {STATUS_TABS.map((tab) => {
          const active = statusFilter === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onStatusChange(tab.id)}
              className={`relative rounded-lg px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                active ? 'text-white' : 'text-[#44474E] hover:text-[#000D21] hover:bg-[#F5F3EF]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId={prefersReduced ? undefined : 'integrity-status-pill'}
                  transition={INTEGRITY_SPRING}
                  className="absolute inset-0 rounded-lg bg-[#0B2341]"
                />
              )}
              <span className="relative z-10">{tab.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
