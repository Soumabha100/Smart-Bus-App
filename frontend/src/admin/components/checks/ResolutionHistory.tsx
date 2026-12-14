import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ChevronLeft, ChevronRight, History, X } from 'lucide-react'
import { useResolutionHistory } from '../../hooks/useDataChecks'
import {
  INTEGRITY_BACKDROP_VARIANTS,
  INTEGRITY_MODAL_VARIANTS,
} from './integrityMotion'

interface ResolutionHistoryProps {
  open: boolean
  onClose: () => void
}

function OutcomeBadge({ outcome }: { outcome: string }) {
  if (outcome === 'RESOLVED') {
    return (
      <span className="inline-flex rounded-full bg-[#00522C]/10 px-2.5 py-0.5 text-[11.5px] font-semibold text-[#00522C]">
        Resolved
      </span>
    )
  }
  if (outcome === 'VERIFIED_EXCEPTION' || outcome === 'DISTINCT_PAIR') {
    return (
      <span className="inline-flex rounded-full bg-[#0B2341]/10 px-2.5 py-0.5 text-[11.5px] font-semibold text-[#0B2341]">
        Verified Exception
      </span>
    )
  }
  if (outcome === 'SAVED_RECHECK_PENDING') {
    return (
      <span className="inline-flex rounded-full bg-[#FC7728]/15 px-2.5 py-0.5 text-[11.5px] font-semibold text-[#A04100]">
        Recheck Pending
      </span>
    )
  }
  return (
    <span className="inline-flex rounded-full bg-[#92400E]/10 px-2.5 py-0.5 text-[11.5px] font-semibold text-[#92400E]">
      {outcome}
    </span>
  )
}

export function ResolutionHistory({ open, onClose }: ResolutionHistoryProps) {
  const prefersReduced = useReducedMotion()
  const [checkFilter, setCheckFilter] = useState('')
  const [page, setPage] = useState(0)

  const { data, isLoading, isError, refetch } = useResolutionHistory({
    checkId: checkFilter,
    page,
    size: 12,
    enabled: open,
  })

  useEffect(() => {
    if (!open) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="history-backdrop"
          variants={prefersReduced ? undefined : INTEGRITY_BACKDROP_VARIANTS}
          initial="hidden"
          animate="visible"
          exit="exit"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose()
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B2341]/45 backdrop-blur-[4px] p-0 sm:p-4"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="resolution-history-title"
            variants={prefersReduced ? undefined : INTEGRITY_MODAL_VARIANTS}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="flex h-full w-full sm:h-auto sm:max-h-[88dvh] sm:w-[75vw] sm:max-w-[1120px] flex-col overflow-hidden sm:rounded-[20px] bg-white shadow-[0_24px_60px_rgba(11,35,65,0.22)] border border-[#E5E3DF]"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-4 border-b border-[#E5E3DF] bg-[#FBF9F5] px-6 py-4">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#0B2341] text-white">
                  <History className="h-5 w-5" />
                </span>
                <div>
                  <h2 id="resolution-history-title" className="text-[18px] font-bold text-[#000D21]">
                    Integrity Resolution History
                  </h2>
                  <p className="text-[12.5px] text-[#44474E]">
                    Audited catalog corrections, exception approvals, and post-save verification outcomes
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close resolution history"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#DEDCD7] bg-white text-[#44474E] hover:bg-[#F5F3EF] hover:text-[#000D21]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Filter Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFECE7] px-6 py-3 bg-white">
              <select
                value={checkFilter}
                onChange={(e) => {
                  setCheckFilter(e.target.value)
                  setPage(0)
                }}
                aria-label="Filter history by integrity check"
                className="h-9 rounded-lg border border-[#DEDCD7] bg-[#FBF9F5] px-3 text-[13px] text-[#000D21] focus:border-[#0B2341] focus:outline-none"
              >
                <option value="">All Integrity Checks</option>
                <option value="routes-without-service">Directory-only routes</option>
                <option value="routes-without-stops">Routes without stops</option>
                <option value="stops-unmapped-to-city">Unmapped stops</option>
                <option value="cross-district-city-mappings">Cross-district mappings</option>
                <option value="probable-duplicate-stops">Probable duplicate stops</option>
                <option value="route-stop-sequence-gaps">Route sequence gaps</option>
                <option value="out-of-bounds-coordinates">GPS coordinates</option>
                <option value="route-endpoint-mismatch">Route endpoint mismatches</option>
                <option value="required-custom-fields-missing">Required custom fields</option>
              </select>
              <span className="text-[12.5px] text-[#44474E]">
                {data?.totalElements ?? 0} logged resolutions
              </span>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-6 py-4">
              {isLoading ? (
                <div className="space-y-3">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="h-12 rounded-lg bg-[#F5F3EF] animate-pulse" />
                  ))}
                </div>
              ) : isError ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-[13.5px] text-[#BA1A1A]">Failed to load resolution history.</p>
                  <button
                    type="button"
                    onClick={() => void refetch()}
                    className="rounded-lg border border-[#0B2341] px-3.5 py-1.5 text-[12.5px] font-semibold text-[#0B2341]"
                  >
                    Retry
                  </button>
                </div>
              ) : (data?.items.length ?? 0) === 0 ? (
                <div className="py-12 text-center text-[13.5px] text-[#44474E]">
                  No manual resolution actions have been logged for this filter yet.
                </div>
              ) : (
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead className="bg-[#F5F3EF] text-[11.5px] font-bold uppercase tracking-wider text-[#44474E]">
                    <tr>
                      <th className="px-3.5 py-2.5">Timestamp</th>
                      <th className="px-3.5 py-2.5">Admin</th>
                      <th className="px-3.5 py-2.5">Check &amp; Action</th>
                      <th className="px-3.5 py-2.5">Record</th>
                      <th className="px-3.5 py-2.5">Reason</th>
                      <th className="px-3.5 py-2.5">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE7]">
                    {data?.items.map((item) => (
                      <tr key={item.id} className="hover:bg-[#FBF9F5]">
                        <td className="px-3.5 py-3 whitespace-nowrap text-[12px] text-[#44474E]">
                          {new Date(item.createdAt).toLocaleString()}
                        </td>
                        <td className="px-3.5 py-3 font-semibold text-[#000D21] whitespace-nowrap">
                          {item.actorUsername}
                        </td>
                        <td className="px-3.5 py-3">
                          <div className="font-semibold text-[#000D21]">{item.checkTitle}</div>
                          <div className="font-mono text-[11px] text-[#44474E]">{item.actionType}</div>
                        </td>
                        <td className="px-3.5 py-3">
                          <div className="font-medium text-[#000D21]">{item.recordLabel}</div>
                          <div className="font-mono text-[11px] text-[#44474E]">{item.recordKey}</div>
                        </td>
                        <td className="px-3.5 py-3 text-[#44474E] max-w-[260px]">
                          <p className="line-clamp-2">{item.reason || '—'}</p>
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap">
                          <OutcomeBadge outcome={item.outcome} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between border-t border-[#E5E3DF] bg-[#FBF9F5] px-6 py-3.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#DEDCD7] bg-white px-2.5 text-[12px] font-semibold disabled:opacity-45"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <span className="text-[12px] text-[#44474E]">
                  Page {page + 1} of {Math.max(1, data?.totalPages ?? 1)}
                </span>
                <button
                  type="button"
                  disabled={!data || page >= data.totalPages - 1}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#DEDCD7] bg-white px-2.5 text-[12px] font-semibold disabled:opacity-45"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-[#0B2341] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#0B2341]/90"
              >
                Close
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
