import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Info,
  MinusCircle,
} from 'lucide-react'
import type { DataCheckItem, FindingRow } from '../../types/admin'
import { FindingsTable } from './FindingsTable'
import {
  INTEGRITY_ACCORDION_VARIANTS,
  INTEGRITY_EASE,
  INTEGRITY_TAP_SCALE,
} from './integrityMotion'

interface IntegrityCheckGroupProps {
  check: DataCheckItem
  expanded: boolean
  onToggleExpand: () => void
  searchQuery: string
  statusFilter: string
  page: number
  pageSize: number
  onPageChange: (page: number) => void
  onPageSizeChange: (size: number) => void
  onStatusFilterChange: (status: string) => void
  onViewDetails: (finding: FindingRow) => void
  onReviewAndResolve: (finding: FindingRow) => void
}

export function IntegrityCheckGroup({
  check,
  expanded,
  onToggleExpand,
  searchQuery,
  statusFilter,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  onStatusFilterChange,
  onViewDetails,
  onReviewAndResolve,
}: IntegrityCheckGroupProps) {
  const prefersReduced = useReducedMotion()
  const status =
    check.status ?? (check.count === 0 ? 'PASSED' : 'NEEDS_REVIEW')

  const isNotApplicable = status === 'NOT_APPLICABLE'
  const isPassed = status === 'PASSED'

  const iconMeta = isNotApplicable
    ? {
        Icon: MinusCircle,
        pillBg: 'bg-[#F5F3EF] text-[#44474E] border-[#E5E3DF]',
        iconBg: 'bg-[#F5F3EF] text-[#44474E]',
        statusText: 'Not Applicable',
      }
    : isPassed
      ? {
          Icon: CheckCircle2,
          pillBg: 'bg-[#00522C]/10 text-[#00522C] border-[#00522C]/20',
          iconBg: 'bg-[#00522C]/10 text-[#00522C]',
          statusText: 'Passed · 0 findings',
        }
      : check.severity === 'INFO'
        ? {
            Icon: Info,
            pillBg: 'bg-[#0B2341]/10 text-[#0B2341] border-[#0B2341]/20',
            iconBg: 'bg-[#0B2341]/8 text-[#0B2341]',
            statusText: `${check.count.toLocaleString()} findings`,
          }
        : {
            Icon: AlertTriangle,
            pillBg: 'bg-[#FC7728]/14 text-[#A04100] border-[#FC7728]/30',
            iconBg: 'bg-[#FC7728]/14 text-[#A04100]',
            statusText: `${check.count.toLocaleString()} findings`,
          }

  const { Icon } = iconMeta

  return (
    <div
      className={`overflow-hidden rounded-[14px] border bg-white transition-shadow ${
        expanded
          ? 'border-[#0B2341]/30 shadow-[0_6px_22px_rgba(11,35,65,0.06)]'
          : 'border-[#E5E3DF] shadow-[0_1px_2px_rgba(11,35,65,0.04)]'
      }`}
    >
      {/* Category Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 px-5 py-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <span
            className={`mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconMeta.iconBg}`}
          >
            <Icon className="h-5 w-5" />
          </span>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[16px] font-bold text-[#000D21] tracking-tight">
                {check.title}
              </h2>
              <span className="rounded-md bg-[#F5F3EF] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#44474E]">
                {check.entityLabel || check.targetResource}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11.5px] font-bold ${iconMeta.pillBg}`}
              >
                {iconMeta.statusText}
              </span>
            </div>
            <p className="text-[13px] text-[#44474E] leading-relaxed">
              {check.description}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 self-end md:self-center">
          <motion.button
            type="button"
            whileTap={prefersReduced ? undefined : { scale: INTEGRITY_TAP_SCALE }}
            onClick={onToggleExpand}
            aria-expanded={expanded}
            className={`inline-flex items-center gap-2 rounded-[9px] px-3.5 py-2 text-[13px] font-semibold transition-colors ${
              expanded
                ? 'bg-[#0B2341] text-white'
                : check.count > 0
                  ? 'border border-[#0B2341] bg-white text-[#0B2341] hover:bg-[#0B2341]/5'
                  : 'border border-[#DEDCD7] bg-[#FBF9F5] text-[#44474E] hover:bg-[#F5F3EF]'
            }`}
          >
            <span>{expanded ? 'Hide Findings' : check.count > 0 ? 'Review Findings' : 'Inspect Rule'}</span>
            <motion.span
              animate={{ rotate: expanded ? 180 : 0 }}
              transition={prefersReduced ? { duration: 0 } : { duration: 0.22, ease: INTEGRITY_EASE }}
              className="inline-flex"
            >
              <ChevronDown className="h-4 w-4" />
            </motion.span>
          </motion.button>
        </div>
      </div>

      {/* Expandable Paginated Table */}
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="content"
            initial={prefersReduced ? false : 'collapsed'}
            animate="expanded"
            exit={prefersReduced ? undefined : 'collapsed'}
            variants={INTEGRITY_ACCORDION_VARIANTS}
            className="overflow-hidden"
          >
            {isNotApplicable ? (
              <div className="border-t border-[#EFECE7] bg-[#FBF9F5] px-6 py-5 text-[13px] text-[#44474E]">
                No active required custom field definitions are currently configured in{' '}
                <span className="font-mono">admin_ops.custom_field_definitions</span>. Configure required
                fields on the Custom Fields page to activate coverage checks.
              </div>
            ) : (
              <FindingsTable
                checkId={check.id}
                searchQuery={searchQuery}
                statusFilter={statusFilter}
                page={page}
                pageSize={pageSize}
                onPageChange={onPageChange}
                onPageSizeChange={onPageSizeChange}
                onStatusFilterChange={onStatusFilterChange}
                onViewDetails={onViewDetails}
                onReviewAndResolve={onReviewAndResolve}
              />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
