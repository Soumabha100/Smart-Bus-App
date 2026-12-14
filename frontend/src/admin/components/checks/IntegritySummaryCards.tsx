import { motion, useReducedMotion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, Layers, MinusCircle } from 'lucide-react'
import { INTEGRITY_CARD_STAGGER, INTEGRITY_EASE, INTEGRITY_TAP_SCALE } from './integrityMotion'
import type { DataChecksReport } from '../../types/admin'

export type SummaryFilterStatus = 'ALL' | 'PASSED' | 'NEEDS_REVIEW' | 'NOT_APPLICABLE'

interface IntegritySummaryCardsProps {
  report?: DataChecksReport
  loading: boolean
  isError: boolean
  activeStatus: SummaryFilterStatus
  onSelectStatus: (status: SummaryFilterStatus) => void
}

export function IntegritySummaryCards({
  report,
  loading,
  isError,
  activeStatus,
  onSelectStatus,
}: IntegritySummaryCardsProps) {
  const prefersReduced = useReducedMotion()

  const summary = report?.summary ?? {
    totalChecks: report?.checks.length ?? 0,
    passedChecks:
      report?.checks.filter((c) => (c.status ?? (c.count === 0 ? 'PASSED' : 'NEEDS_REVIEW')) === 'PASSED')
        .length ?? 0,
    needsReviewChecks:
      report?.checks.filter(
        (c) => (c.status ?? (c.count === 0 ? 'PASSED' : 'NEEDS_REVIEW')) === 'NEEDS_REVIEW',
      ).length ?? 0,
    notApplicableChecks:
      report?.checks.filter((c) => c.status === 'NOT_APPLICABLE').length ?? 0,
  }

  const cards: Array<{
    id: SummaryFilterStatus
    label: string
    value: number | string
    sub: string
    icon: typeof Layers
    accentClass: string
    iconBg: string
  }> = [
    {
      id: 'ALL',
      label: 'Total Checks',
      value: isError ? '—' : summary.totalChecks,
      sub: isError ? 'Scan unavailable' : `${report?.totalFindings ?? 0} total findings`,
      icon: Layers,
      accentClass: 'text-[#000D21]',
      iconBg: 'bg-[#0B2341]/8 text-[#0B2341]',
    },
    {
      id: 'PASSED',
      label: 'Passed',
      value: isError ? '—' : summary.passedChecks,
      sub: isError ? 'Unable to verify' : 'Zero active violations',
      icon: CheckCircle2,
      accentClass: 'text-[#00522C]',
      iconBg: 'bg-[#00522C]/10 text-[#00522C]',
    },
    {
      id: 'NEEDS_REVIEW',
      label: 'Needs Review',
      value: isError ? '—' : summary.needsReviewChecks,
      sub: isError ? 'Unable to verify' : 'Requires manual triage',
      icon: AlertTriangle,
      accentClass: 'text-[#92400E]',
      iconBg: 'bg-[#FC7728]/14 text-[#A04100]',
    },
    {
      id: 'NOT_APPLICABLE',
      label: 'Not Applicable',
      value: isError ? '—' : summary.notApplicableChecks,
      sub: isError ? 'Unable to verify' : 'Inactive / unconfigured rules',
      icon: MinusCircle,
      accentClass: 'text-[#44474E]',
      iconBg: 'bg-[#F5F3EF] text-[#44474E]',
    },
  ]

  return (
    <section
      aria-label="Integrity check summary statistics"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
    >
      {cards.map((card, index) => {
        const Icon = card.icon
        const isActive = activeStatus === card.id
        return (
          <motion.button
            key={card.id}
            type="button"
            onClick={() => onSelectStatus(card.id)}
            initial={prefersReduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={
              prefersReduced
                ? { duration: 0 }
                : { delay: index * INTEGRITY_CARD_STAGGER, duration: 0.28, ease: INTEGRITY_EASE }
            }
            whileHover={prefersReduced ? undefined : { y: -2 }}
            whileTap={prefersReduced ? undefined : { scale: INTEGRITY_TAP_SCALE }}
            aria-pressed={isActive}
            className={`group relative text-left rounded-[14px] border bg-white p-5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B2341] ${
              isActive
                ? 'border-[#0B2341] ring-2 ring-[#0B2341]/12 shadow-sm'
                : 'border-[#E5E3DF] hover:border-[#0B2341]/35 shadow-[0_1px_2px_rgba(11,35,65,0.04)]'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#44474E]">
                  {card.label}
                </p>
                <div className="mt-2 flex items-baseline gap-2">
                  {loading ? (
                    <span className="inline-block h-8 w-14 rounded-lg bg-[#F5F3EF] animate-pulse" />
                  ) : (
                    <span className={`text-[30px] font-bold tracking-tight leading-none ${card.accentClass}`}>
                      {card.value}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-[12px] text-[#44474E]">{card.sub}</p>
              </div>
              <span
                className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${card.iconBg}`}
              >
                <Icon className="h-5 w-5" />
              </span>
            </div>
          </motion.button>
        )
      })}
    </section>
  )
}
