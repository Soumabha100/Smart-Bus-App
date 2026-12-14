import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Eye,
  RefreshCw,
} from 'lucide-react'
import { useCheckFindings } from '../../hooks/useDataChecks'
import { copyToClipboard } from '../../utils/copyToClipboard'
import type { FindingRow } from '../../types/admin'
import { INTEGRITY_TAP_SCALE } from './integrityMotion'

interface FindingsTableProps {
  checkId: string
  searchQuery: string
  statusFilter: string
  page: number
  pageSize: number
  onPageChange: (nextPage: number) => void
  onPageSizeChange: (nextSize: number) => void
  onStatusFilterChange: (nextStatus: string) => void
  onViewDetails: (finding: FindingRow) => void
  onReviewAndResolve: (finding: FindingRow) => void
}

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100]

function buildPageNumbers(currentPage: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i)
  }
  const pages: Array<number | 'ellipsis'> = [0]
  if (currentPage > 2) pages.push('ellipsis')
  const start = Math.max(1, currentPage - 1)
  const end = Math.min(totalPages - 2, currentPage + 1)
  for (let i = start; i <= end; i += 1) pages.push(i)
  if (currentPage < totalPages - 3) pages.push('ellipsis')
  pages.push(totalPages - 1)
  return pages
}

function StatusBadge({ status }: { status: string }) {
  if (status === 'Verified Exception') {
    return (
      <span className="inline-flex items-center rounded-full bg-[#00522C]/10 px-2.5 py-0.5 text-[11.5px] font-semibold text-[#00522C]">
        Verified Exception
      </span>
    )
  }
  if (status === 'Under Review') {
    return (
      <span className="inline-flex items-center rounded-full bg-[#FC7728]/15 px-2.5 py-0.5 text-[11.5px] font-semibold text-[#A04100]">
        Under Review
      </span>
    )
  }
  return (
    <span className="inline-flex items-center rounded-full bg-[#92400E]/10 px-2.5 py-0.5 text-[11.5px] font-semibold text-[#92400E]">
      Unresolved
    </span>
  )
}

export function FindingsTable({
  checkId,
  searchQuery,
  statusFilter,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  onStatusFilterChange,
  onViewDetails,
  onReviewAndResolve,
}: FindingsTableProps) {
  const prefersReduced = useReducedMotion()
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const { data, isLoading, isFetching, isError, error, refetch } = useCheckFindings(checkId, {
    q: searchQuery,
    status: statusFilter,
    page,
    size: pageSize,
    enabled: true,
  })

  const handleCopy = async (id: string) => {
    if (await copyToClipboard(id)) {
      setCopiedId(id)
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1400)
    }
  }

  const supportsExceptionFilter =
    checkId === 'cross-district-city-mappings' || checkId === 'probable-duplicate-stops'

  if (isLoading && !data) {
    return (
      <div className="p-4 space-y-2.5" aria-busy="true" aria-label="Loading affected records">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="h-12 w-full rounded-lg bg-[#F5F3EF] animate-pulse" />
        ))}
      </div>
    )
  }

  if (isError) {
    return (
      <div className="p-6 text-center space-y-3 bg-[#FFF8F6]">
        <p className="text-[13.5px] font-medium text-[#BA1A1A]">
          Unable to load findings ({error instanceof Error ? error.message : 'Request failed'}).
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#0B2341]/25 bg-white px-3.5 py-1.5 text-[12.5px] font-semibold text-[#0B2341] hover:bg-[#F5F3EF]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry Loading Findings
        </button>
      </div>
    )
  }

  const items = data?.items ?? []
  const total = data?.totalElements ?? 0
  const totalPages = data?.totalPages ?? 0
  const pageNumbers = buildPageNumbers(page, totalPages)

  return (
    <div className="border-t border-[#E5E3DF] bg-white">
      {/* Sub-toolbar inside category for exception status & count */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#FBF9F5] border-b border-[#EFECE7] text-[12.5px]">
        <div className="flex items-center gap-2 text-[#44474E]">
          <span>
            Showing <strong className="text-[#000D21]">{items.length}</strong> of{' '}
            <strong className="text-[#000D21]">{total.toLocaleString()}</strong> matching records
          </span>
          {isFetching && (
            <span className="inline-flex items-center gap-1 text-[#0B2341]">
              <RefreshCw className="h-3 w-3 animate-spin" />
              Refreshing
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {supportsExceptionFilter && (
            <select
              value={statusFilter}
              onChange={(e) => onStatusFilterChange(e.target.value)}
              aria-label="Filter findings by review decision status"
              className="h-8 rounded-lg border border-[#DEDCD7] bg-white px-2.5 text-[12px] font-medium text-[#000D21] focus:border-[#0B2341] focus:outline-none"
            >
              <option value="ALL">All Open &amp; Under Review</option>
              <option value="UNRESOLVED">Unresolved Only</option>
              <option value="UNDER_REVIEW">Under Review</option>
              <option value="VERIFIED_EXCEPTION">Verified Exceptions / Distinct</option>
            </select>
          )}
          <label className="flex items-center gap-1.5 text-[12px] text-[#44474E]">
            <span>Rows:</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              aria-label="Rows per page"
              className="h-8 rounded-lg border border-[#DEDCD7] bg-white px-2 text-[12px] font-semibold text-[#000D21] focus:border-[#0B2341] focus:outline-none"
            >
              {PAGE_SIZE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="px-6 py-8 text-center text-[13.5px] text-[#44474E]">
          No findings match your active search or status filter in this category.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead className="sticky top-0 z-10 bg-[#F5F3EF] text-[11.5px] font-bold uppercase tracking-[0.05em] text-[#44474E] border-b border-[#E5E3DF]">
              <tr>
                <th className="px-4 py-3 whitespace-nowrap">Record ID</th>
                <th className="px-4 py-3">Record Name</th>
                <th className="px-4 py-3 whitespace-nowrap">Entity</th>
                <th className="px-4 py-3">Current Value</th>
                <th className="px-4 py-3">Detected Issue</th>
                <th className="px-4 py-3 whitespace-nowrap">Status</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE7]">
              {items.map((row) => {
                const isCopied = copiedId === row.recordId
                return (
                  <tr
                    key={row.findingKey}
                    className="transition-colors duration-150 hover:bg-[#FBF9F5]"
                  >
                    <td className="px-4 py-3 align-middle whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5 rounded-md bg-[#F5F3EF] px-2 py-1 font-mono text-[11.5px] text-[#0B2341]">
                        <span className="max-w-[175px] truncate" title={row.recordId}>
                          {row.recordId}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(row.recordId)}
                          aria-label={`Copy record ID ${row.recordId}`}
                          className="text-[#44474E] hover:text-[#0B2341]"
                        >
                          {isCopied ? (
                            <Check className="h-3.5 w-3.5 text-[#00522C]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 align-middle font-semibold text-[#000D21] max-w-[240px]">
                      <div className="truncate" title={row.recordName}>
                        {row.recordName}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-middle whitespace-nowrap text-[#44474E]">
                      {row.entityType}
                    </td>
                    <td className="px-4 py-3 align-middle text-[#44474E] max-w-[240px]">
                      <div className="truncate" title={row.currentValue}>
                        {row.currentValue || '—'}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-middle text-[#44474E] max-w-[260px]">
                      <div className="truncate" title={row.detectedIssue}>
                        {row.detectedIssue}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-middle whitespace-nowrap">
                      <StatusBadge status={row.resolutionStatus} />
                    </td>
                    <td className="px-4 py-3 align-middle text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-2">
                        <motion.button
                          type="button"
                          whileTap={prefersReduced ? undefined : { scale: INTEGRITY_TAP_SCALE }}
                          onClick={() => onViewDetails(row)}
                          className="inline-flex items-center gap-1 rounded-[8px] border border-[#DEDCD7] bg-white px-2.5 py-1.5 text-[12px] font-semibold text-[#44474E] hover:bg-[#F5F3EF] hover:text-[#000D21]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View Details
                        </motion.button>
                        <motion.button
                          type="button"
                          whileTap={prefersReduced ? undefined : { scale: INTEGRITY_TAP_SCALE }}
                          onClick={() => onReviewAndResolve(row)}
                          className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#0B2341] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#0B2341] hover:bg-[#0B2341] hover:text-white transition-colors"
                        >
                          <ClipboardCheck className="h-3.5 w-3.5" />
                          Review &amp; Resolve
                        </motion.button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Numbered server-side pagination */}
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[#EFECE7] bg-[#FBF9F5]">
          <p className="text-[12px] text-[#44474E]">
            Page <strong className="text-[#000D21]">{page + 1}</strong> of{' '}
            <strong className="text-[#000D21]">{totalPages}</strong>
          </p>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={page <= 0}
              onClick={() => onPageChange(page - 1)}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#DEDCD7] bg-white px-2.5 text-[12px] font-semibold text-[#000D21] disabled:opacity-45 hover:bg-[#F5F3EF]"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            {pageNumbers.map((entry, idx) =>
              entry === 'ellipsis' ? (
                <span key={`el-${idx}`} className="px-1.5 text-[12px] text-[#44474E]">
                  …
                </span>
              ) : (
                <button
                  key={entry}
                  type="button"
                  onClick={() => onPageChange(entry)}
                  aria-current={entry === page ? 'page' : undefined}
                  className={`h-8 min-w-[32px] rounded-lg px-2 text-[12px] font-semibold transition-colors ${
                    entry === page
                      ? 'bg-[#0B2341] text-white'
                      : 'border border-[#DEDCD7] bg-white text-[#000D21] hover:bg-[#F5F3EF]'
                  }`}
                >
                  {entry + 1}
                </button>
              ),
            )}
            <button
              type="button"
              disabled={page >= totalPages - 1}
              onClick={() => onPageChange(page + 1)}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#DEDCD7] bg-white px-2.5 text-[12px] font-semibold text-[#000D21] disabled:opacity-45 hover:bg-[#F5F3EF]"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
