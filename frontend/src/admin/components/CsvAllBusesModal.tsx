import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Ban,
  CheckCircle2,
  Database,
  EyeOff,
  Play,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import { ADMIN_EASE } from './adminMotionConfig'
import { CsvStagedBusCard, type CsvRowEditablePatch } from './CsvStagedBusCard'
import type { DuplicateCheckStatus } from '../context/adminCsvImportHook'
import type { CsvBusImportRow, CsvRowAction } from '../utils/csvBusParser'
import type { CatalogOperatorOption, CatalogStopOption } from '../utils/smartBusAutoAssign'

type ModalFilterTab = 'all' | 'ready' | 'new' | 'duplicates' | 'errors'

interface CsvAllBusesModalProps {
  open: boolean
  filename: string | null
  rows: CsvBusImportRow[]
  catalogStops: CatalogStopOption[]
  catalogOperators: CatalogOperatorOption[]
  importing: boolean
  duplicateCheckStatus?: DuplicateCheckStatus
  readyCount: number
  addCount: number
  replaceCount: number
  skipCount: number
  onClose: () => void
  onChangeAction: (rowIndex: number, action: CsvRowAction) => void
  onToggleExpand: (rowIndex: number) => void
  onUpdateFields: (rowIndex: number, patch: CsvRowEditablePatch) => void
  onChangeStopsText: (rowIndex: number, rawText: string) => void
  onSelectCatalogStop: (rowIndex: number, stopIdx: number, stop: CatalogStopOption) => void
  onSelectCreateNewStop: (rowIndex: number, stopIdx: number) => void
  onBulkResolveDbMatches: (action: 'replace' | 'skip') => void
  onCommitBatch: () => void
}

export function CsvAllBusesModal({
  open,
  filename,
  rows,
  catalogStops,
  catalogOperators,
  importing,
  duplicateCheckStatus = 'verified',
  readyCount,
  addCount,
  replaceCount,
  skipCount,
  onClose,
  onChangeAction,
  onToggleExpand,
  onUpdateFields,
  onChangeStopsText,
  onSelectCatalogStop,
  onSelectCreateNewStop,
  onBulkResolveDbMatches,
  onCommitBatch,
}: CsvAllBusesModalProps) {
  const [filterTab, setFilterTab] = useState<ModalFilterTab>('all')
  const [search, setSearch] = useState('')
  const [hideSkipped, setHideSkipped] = useState(false)
  const [bulkNotice, setBulkNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !importing) {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, importing, onClose])

  const duplicateCount = useMemo(
    () => rows.filter((r) => Boolean(r.dbMatch?.matched) || Boolean(r.inCsvDuplicateOfRow)).length,
    [rows],
  )

  const newCount = useMemo(
    () => rows.filter((r) => !r.dbMatch?.matched && !r.inCsvDuplicateOfRow).length,
    [rows],
  )

  const errorCount = useMemo(
    () =>
      rows.filter(
        (r) => r.importStatus === 'error' || (r.action !== 'skip' && r.validationErrors.length > 0),
      ).length,
    [rows],
  )

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((r) => {
      if (hideSkipped && r.action === 'skip' && filterTab !== 'duplicates') return false
      if (filterTab === 'ready' && (r.action === 'skip' || r.validationErrors.length > 0)) return false
      if (filterTab === 'new' && (r.dbMatch?.matched || r.inCsvDuplicateOfRow)) return false
      if (filterTab === 'duplicates' && !r.dbMatch?.matched && !r.inCsvDuplicateOfRow) return false
      if (
        filterTab === 'errors' &&
        r.importStatus !== 'error' &&
        (r.action === 'skip' || r.validationErrors.length === 0)
      ) {
        return false
      }
      if (!q) return true
      return (
        r.publishedBusName.toLowerCase().includes(q) ||
        r.publicRouteNumber.toLowerCase().includes(q) ||
        r.operatorName.toLowerCase().includes(q) ||
        r.stops.some((s) => s.stopName.toLowerCase().includes(q))
      )
    })
  }, [rows, filterTab, search, hideSkipped])

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="View All CSV Buses"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
        >
          {/* Dimmed backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: ADMIN_EASE }}
            onClick={() => {
              if (!importing) onClose()
            }}
            className="absolute inset-0 bg-[#0B2341]/55 backdrop-blur-xs"
          />

          {/* Modal panel */}
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.985 }}
            transition={{ duration: 0.18, ease: ADMIN_EASE }}
            className="relative w-full max-w-6xl max-h-[92dvh] rounded-3xl bg-[#FBF9F5] border border-[#E5E1D8] shadow-[0_28px_70px_-18px_rgba(11,35,65,0.4)] flex flex-col overflow-hidden"
          >
            {/* Modal Header */}
            <div className="px-5 py-4 bg-white border-b border-[#EAE8E4] flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base sm:text-lg font-extrabold text-[#000D21]">
                    All CSV Buses ({rows.length})
                  </h3>
                  {filename && (
                    <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-md bg-[#FBF9F5] border border-[#E5E1D8] text-[#526174]">
                      {filename}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#526174] mt-0.5">
                  Review, edit stops or fares, and choose <strong className="text-[#0B2341]">Add</strong>,{' '}
                  <strong className="text-[#A04100]">Replace</strong>, or{' '}
                  <strong className="text-[#526174]">Skip</strong> before committing to PostgreSQL.
                </p>
              </div>

              <button
                type="button"
                disabled={importing}
                onClick={onClose}
                aria-label="Close View All modal"
                className="w-9 h-9 rounded-xl border border-[#E5E1D8] bg-[#FBF9F5] text-[#0B2341] hover:bg-[#EAE8E4]/60 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Filter & Bulk Action Toolbar */}
            <div className="px-5 py-3 bg-white/80 border-b border-[#EAE8E4] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'all', label: `All (${rows.length})` },
                  { id: 'ready', label: `Ready (${readyCount})` },
                  { id: 'new', label: `New (${newCount})` },
                  { id: 'duplicates', label: `Duplicates / In DB (${duplicateCount})` },
                  { id: 'errors', label: `Needs Fix (${errorCount})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterTab(tab.id as ModalFilterTab)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      filterTab === tab.id
                        ? 'bg-[#0B2341] text-white'
                        : 'bg-[#FBF9F5] border border-[#E5E1D8] text-[#526174] hover:text-[#0B2341]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#526174] absolute left-2.5 top-2.5" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter buses, routes, stops…"
                    className="rounded-xl border border-[#D4D6DE] bg-white pl-8 pr-3 py-1.5 text-xs text-[#000D21] w-56 focus:border-[#0B2341] focus:outline-none"
                  />
                </div>

                {skipCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setHideSkipped((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer ${
                      hideSkipped
                        ? 'bg-[#0B2341] border-[#0B2341] text-white'
                        : 'bg-white border-[#E5E1D8] text-[#0B2341] hover:bg-[#F5F3EF]'
                    }`}
                  >
                    <EyeOff className="w-3 h-3" />
                    {hideSkipped ? `Showing Ready Only (Hiding ${skipCount})` : `Hide Skipped (${skipCount})`}
                  </button>
                )}

                {duplicateCount > 0 && (
                  <>
                    <button
                      type="button"
                      disabled={importing}
                      onClick={() => {
                        onBulkResolveDbMatches('replace')
                        setHideSkipped(false)
                        setBulkNotice(
                          `Switched all ${duplicateCount} DB matches to Replace existing records in PostgreSQL.`,
                        )
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#FFF7F0] border border-[#FC7728]/45 text-[11px] font-bold text-[#A04100] hover:bg-[#FFDBCB]/65 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Replace All DB Matches
                    </button>
                    <button
                      type="button"
                      disabled={importing}
                      onClick={() => {
                        onBulkResolveDbMatches('skip')
                        setHideSkipped(true)
                        if (filterTab === 'duplicates') setFilterTab('ready')
                        setBulkNotice(
                          `Skipped all ${duplicateCount} duplicate rows. Hiding skipped items so you can review or apply the remaining ${readyCount} buses.`,
                        )
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-[#E5E1D8] text-[11px] font-bold text-[#526174] hover:text-[#0B2341] cursor-pointer"
                    >
                      <Ban className="w-3 h-3" />
                      Skip All Duplicates
                    </button>
                  </>
                )}
              </div>
            </div>

            {bulkNotice && (
              <div className="px-5 py-2 bg-[#E3F6EC] border-b border-[#00522C]/20 flex items-center justify-between gap-2 text-xs font-semibold text-[#00522C]">
                <span>{bulkNotice}</span>
                <button
                  type="button"
                  onClick={() => setBulkNotice(null)}
                  className="text-[11px] font-bold underline cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Scrollable Cards Body using shared CsvStagedBusCard */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 admin-table-scroll">
              {filteredRows.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#D4D6DE] bg-white p-10 text-center text-xs text-[#526174]">
                  No CSV bus rows match this filter.
                </div>
              ) : (
                filteredRows.map((row) => (
                  <CsvStagedBusCard
                    key={row.rowIndex}
                    row={row}
                    catalogStops={catalogStops}
                    catalogOperators={catalogOperators}
                    importing={importing}
                    duplicateCheckStatus={duplicateCheckStatus}
                    onChangeAction={onChangeAction}
                    onToggleExpand={onToggleExpand}
                    onUpdateFields={onUpdateFields}
                    onChangeStopsText={onChangeStopsText}
                    onSelectCatalogStop={onSelectCatalogStop}
                    onSelectCreateNewStop={onSelectCreateNewStop}
                  />
                ))
              )}
            </div>

            {/* Persistent Modal Footer */}
            <div className="px-5 py-3.5 bg-white border-t border-[#EAE8E4] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EFF3F7] text-[#0B2341]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Add: {addCount}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FFF7F0] text-[#A04100]">
                  <Database className="w-3.5 h-3.5" />
                  Replace DB: {replaceCount}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F5F3EF] text-[#526174]">
                  <Ban className="w-3.5 h-3.5" />
                  Skip: {skipCount}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={importing}
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-[#E5E1D8] bg-white text-xs font-bold text-[#0B2341] hover:bg-[#F5F3EF] cursor-pointer"
                >
                  Done Editing
                </button>
                <button
                  type="button"
                  disabled={importing || readyCount === 0}
                  onClick={() => {
                    onClose()
                    onCommitBatch()
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2341] text-white text-xs font-bold hover:bg-[#000D21] disabled:opacity-50 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 text-[#FC7728]" />
                  Apply {readyCount} Bus{readyCount === 1 ? '' : 'es'} to PostgreSQL
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
