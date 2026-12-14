import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Database,
  Download,
  Eye,
  FileSpreadsheet,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react'
import { ADMIN_EASE } from './adminMotionConfig'
import { CsvAllBusesModal } from './CsvAllBusesModal'
import { CsvStagedBusCard } from './CsvStagedBusCard'
import { useAdminCsvImport } from '../context/adminCsvImportHook'
import { CSV_TEMPLATE_TEXT, type CsvBusImportRow } from '../utils/csvBusParser'
import type { CatalogOperatorOption, CatalogStopOption } from '../utils/smartBusAutoAssign'

interface CsvBulkBusImporterProps {
  catalogOperators: CatalogOperatorOption[]
  catalogStops: CatalogStopOption[]
}

const INLINE_PREVIEW_LIMIT = 5

export function CsvBulkBusImporter({
  catalogOperators,
  catalogStops,
}: CsvBulkBusImporterProps) {
  const {
    filename,
    headerMap,
    rows,
    duplicateCheckStatus,
    duplicateCheckError,
    importing,
    progress,
    autoClearSecondsLeft,
    viewAllOpen,
    setViewAllOpen,
    summary,
    loadCsvContent,
    clearCsv,
    cancelAutoClear,
    runDuplicateScan,
    changeRowAction,
    toggleRowExpand,
    updateRowFields,
    changeRowStopsText,
    selectRowCatalogStop,
    selectRowCreateNewStop,
    bulkResolveDbMatches,
    runBatchImport,
  } = useAdminCsvImport()

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [dragActive, setDragActive] = useState(false)

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    loadCsvContent(file.name, text, catalogOperators, catalogStops)
    e.target.value = ''
  }

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragActive(false)
    const file = e.dataTransfer.files?.[0]
    if (!file) return
    const text = await file.text()
    loadCsvContent(file.name, text, catalogOperators, catalogStops)
  }

  const handleDownloadTemplate = () => {
    const blob = new Blob([CSV_TEMPLATE_TEXT], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'one-go-bus-import-template.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const inlinePreviewRows = useMemo(() => {
    if (rows.length <= INLINE_PREVIEW_LIMIT) return rows
    const priority = [...rows].sort((a, b) => {
      const score = (r: CsvBusImportRow) =>
        r.validationErrors.length > 0
          ? 0
          : r.action !== 'skip' && r.dbMatch?.matched
            ? 1
            : r.action !== 'skip'
              ? 2
              : 3
      return score(a) - score(b) || a.rowIndex - b.rowIndex
    })
    return priority.slice(0, INLINE_PREVIEW_LIMIT)
  }, [rows])

  const checkingDuplicates = duplicateCheckStatus === 'checking'

  return (
    <div className="space-y-5">
      {/* CSV Dropzone Card */}
      <section className="rounded-3xl bg-white border border-[#E5E1D8] p-5 sm:p-6 shadow-[0_4px_20px_-10px_rgba(11,35,65,0.08)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-[#0B2341] text-white inline-flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5 text-[#FC7728]" />
            </span>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-[#000D21]">
                Bulk CSV Bus Uploader
              </h2>
              <p className="text-xs text-[#526174]">
                Upload a CSV containing bus name, comma-separated stops, fares, departures, frequency &amp; minutes — existing buses are automatically detected so you can Add, Replace, or Skip without duplicates.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#E5E1D8] text-xs font-bold text-[#0B2341] hover:bg-[#F5F3EF] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#A04100]" />
              Template .csv
            </button>
            <button
              type="button"
              onClick={() =>
                loadCsvContent(
                  'sample_west_bengal_buses.csv',
                  CSV_TEMPLATE_TEXT,
                  catalogOperators,
                  catalogStops,
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFF7F0] border border-[#FC7728]/35 text-xs font-bold text-[#A04100] hover:bg-[#FFDBCB]/60 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Load Sample 3-Bus CSV
            </button>
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragActive(true)
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`rounded-2xl border-2 border-dashed p-6 transition-colors ${
            dragActive
              ? 'border-[#FC7728] bg-[#FFF7F0]'
              : 'border-[#D4D6DE] bg-[#FBF9F5]/80 hover:border-[#0B2341]/45'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-white border border-[#E5E1D8] flex items-center justify-center shrink-0">
                <Upload className="w-5 h-5 text-[#A04100]" />
              </div>
              <div>
                <div className="text-sm font-extrabold text-[#000D21]">
                  {filename
                    ? `Loaded: ${filename} (${rows.length} bus rows)`
                    : 'Drop your bus schedule .csv file here'}
                </div>
                <p className="text-xs text-[#526174] mt-0.5">
                  Supported columns:{' '}
                  <span className="font-mono text-[#0B2341]">
                    bus_name, stops, minimum_fare, end_to_end_fare, first_departure, last_departure, frequency, minutes
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {rows.length > 0 && (
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => clearCsv(false)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#E5E1D8] bg-white text-xs font-bold text-[#526174] hover:text-[#BA1A1A] cursor-pointer disabled:opacity-45"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              )}
              <button
                type="button"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 rounded-xl bg-[#0B2341] text-white text-xs font-bold hover:bg-[#000D21] cursor-pointer disabled:opacity-45"
              >
                Choose CSV File
              </button>
            </div>
          </div>

          {headerMap && (
            <div className="mt-4 pt-3 border-t border-[#E5E1D8] flex flex-wrap gap-1.5 text-[11px]">
              {[
                { label: 'Bus Name', ok: headerMap.busName >= 0 },
                { label: 'Stops', ok: headerMap.stops >= 0 },
                { label: 'Min Fare', ok: headerMap.minFare >= 0 },
                { label: 'End-to-End Fare', ok: headerMap.endToEndFare >= 0 },
                { label: 'First Dep', ok: headerMap.firstDeparture >= 0 },
                { label: 'Last Dep', ok: headerMap.lastDeparture >= 0 },
                { label: 'Frequency', ok: headerMap.frequency >= 0 },
                { label: 'Minutes', ok: headerMap.minutes >= 0 },
              ].map((col) => (
                <span
                  key={col.label}
                  className={`px-2 py-0.5 rounded-full font-bold ${
                    col.ok ? 'bg-[#E3F6EC] text-[#00522C]' : 'bg-[#F5F3EF] text-[#526174]'
                  }`}
                >
                  {col.label}: {col.ok ? 'Detected' : 'Auto-default'}
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 10-Second Auto-Clear Success Banner with Countdown Animation */}
      <AnimatePresence>
        {rows.length > 0 && autoClearSecondsLeft !== null && (
          <motion.section
            key="csv-autoclear-banner"
            initial={{ opacity: 0, y: -8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.985 }}
            transition={{ duration: 0.22, ease: ADMIN_EASE }}
            aria-label="CSV Auto Clear Countdown"
            className="rounded-3xl border border-[#16834A]/35 bg-[#F2FBF6] p-4 sm:p-5 shadow-[0_6px_24px_-12px_rgba(22,131,74,0.28)] space-y-3 overflow-hidden"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="w-9 h-9 rounded-2xl bg-[#16834A] text-white inline-flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </span>
                <div>
                  <div className="text-sm font-extrabold text-[#00522C] flex flex-wrap items-center gap-2">
                    <span>
                      All {summary.savedCount} bus{summary.savedCount === 1 ? '' : 'es'} added to PostgreSQL!
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-[#16834A]/30 text-[11px] font-mono font-bold text-[#00522C]">
                      <Clock className="w-3 h-3" />
                      Clearing in {autoClearSecondsLeft}s
                    </span>
                  </div>
                  <p className="text-xs text-[#00522C]/85 mt-0.5">
                    {summary.skipCount > 0 ? `${summary.skipCount} duplicate rows safely skipped · ` : ''}
                    Temporary CSV data and memory will automatically clear when the timer finishes.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={cancelAutoClear}
                  className="px-3 py-1.5 rounded-xl bg-white border border-[#16834A]/35 text-xs font-bold text-[#00522C] hover:bg-[#E3F6EC] cursor-pointer"
                >
                  Keep Open
                </button>
                <button
                  type="button"
                  onClick={() => clearCsv(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0B2341] text-white text-xs font-bold hover:bg-[#000D21] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5 text-[#FC7728]" />
                  Clear Now
                </button>
              </div>
            </div>

            <div className="h-1.5 w-full rounded-full bg-[#D7F0E2] overflow-hidden">
              <motion.div
                className="h-full rounded-full bg-[#16834A]"
                initial={{ width: '100%' }}
                animate={{ width: `${Math.max(0, Math.min(100, (autoClearSecondsLeft / 10) * 100))}%` }}
                transition={{ duration: 0.9, ease: 'linear' }}
              />
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Review & Duplicate Resolution Prompt Banner */}
      <AnimatePresence>
        {rows.length > 0 && (
          <motion.section
            key="csv-review-prompt"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: ADMIN_EASE }}
            aria-label="CSV Duplicate Review Prompt"
            className={`rounded-3xl border p-4 sm:p-5 shadow-[0_4px_20px_-10px_rgba(11,35,65,0.08)] space-y-3 ${
              duplicateCheckStatus === 'error'
                ? 'bg-[#FFF5F5] border-[#BA1A1A]/45'
                : summary.totalConflicts > 0
                  ? 'bg-[#FFF8F2] border-[#FC7728]/45'
                  : 'bg-white border-[#E5E1D8]'
            }`}
          >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <span
                className={`w-9 h-9 rounded-2xl inline-flex items-center justify-center shrink-0 ${
                  duplicateCheckStatus === 'error'
                    ? 'bg-[#BA1A1A] text-white'
                    : summary.totalConflicts > 0
                      ? 'bg-[#FC7728] text-white'
                      : 'bg-[#E3F6EC] text-[#00522C]'
                }`}
              >
                {duplicateCheckStatus === 'error' || summary.totalConflicts > 0 ? (
                  <AlertTriangle className="w-4.5 h-4.5" />
                ) : (
                  <CheckCircle2 className="w-4.5 h-4.5" />
                )}
              </span>

              <div>
                <h3 className="text-sm font-extrabold text-[#000D21]">
                  {checkingDuplicates
                    ? 'Checking PostgreSQL catalog for duplicate buses…'
                    : duplicateCheckStatus === 'error'
                      ? 'Database duplicate check could not complete — click Re-check DB'
                      : summary.totalConflicts > 0
                        ? `${summary.dbMatchedCount} existing DB match${summary.dbMatchedCount === 1 ? '' : 'es'}${
                            summary.inCsvDuplicateCount > 0
                              ? ` & ${summary.inCsvDuplicateCount} in-CSV duplicate${summary.inCsvDuplicateCount === 1 ? '' : 's'}`
                              : ''
                          } detected`
                        : `Ready for Review: ${rows.length} new bus${rows.length === 1 ? '' : 'es'} staged cleanly`}
                </h3>
                <p className="text-xs text-[#526174] mt-0.5">
                  {duplicateCheckStatus === 'error'
                    ? 'Restart ./start-admin.sh or verify database connectivity, then click Re-check DB before importing.'
                    : summary.totalConflicts > 0
                      ? 'Review duplicate or similar buses below and choose Add, Replace, or Skip. Click View All to inspect & edit every row before writing to PostgreSQL.'
                      : 'Progress stays preserved even if you go back or switch pages while importing. Open View All to edit any details before saving.'}
                </p>
                {duplicateCheckError && (
                  <p className="text-xs font-bold text-[#BA1A1A] mt-1">{duplicateCheckError}</p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {summary.dbMatchedCount > 0 && (
                <>
                  <button
                    type="button"
                    disabled={importing}
                    onClick={() => bulkResolveDbMatches('replace')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#FC7728]/50 text-xs font-bold text-[#A04100] hover:bg-[#FFDBCB]/50 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Replace Matched ({summary.dbMatchedCount})
                  </button>
                  <button
                    type="button"
                    disabled={importing}
                    onClick={() => bulkResolveDbMatches('skip')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#E5E1D8] text-xs font-bold text-[#526174] hover:text-[#0B2341] cursor-pointer"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    Skip Conflicts
                  </button>
                </>
              )}

              <button
                type="button"
                disabled={checkingDuplicates}
                onClick={() => void runDuplicateScan()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#E5E1D8] text-xs font-bold text-[#0B2341] hover:bg-[#F5F3EF] cursor-pointer"
              >
                <Database className="w-3.5 h-3.5 text-[#526174]" />
                {checkingDuplicates ? 'Checking…' : 'Re-check DB'}
              </button>

              <button
                type="button"
                onClick={() => setViewAllOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B2341] text-white text-xs font-bold hover:bg-[#000D21] cursor-pointer shadow-xs"
              >
                <Eye className="w-3.5 h-3.5 text-[#FC7728]" />
                View All ({rows.length})
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#EAE8E4]/80 text-[11px] font-bold">
            <span className="px-2.5 py-1 rounded-full bg-white border border-[#E5E1D8] text-[#0B2341]">
              Add New: {summary.addReady}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[#FFF3EB] border border-[#FC7728]/35 text-[#A04100]">
              Replace Existing: {summary.replaceReady}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[#F5F3EF] border border-[#E5E1D8] text-[#526174]">
              Skip: {summary.skipCount}
            </span>
            {summary.validationBlocked > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-[#FFDAD6] text-[#93000A]">
                Needs Action / Fix: {summary.validationBlocked}
              </span>
            )}
            <span className="px-2.5 py-1 rounded-full bg-[#E3F6EC] text-[#00522C]">
              Committed: {summary.savedCount}
            </span>
          </div>
        </motion.section>
        )}
      </AnimatePresence>

      {/* Sample Inline Review List + Batch Action Header */}
      <AnimatePresence>
        {rows.length > 0 && (
          <motion.section
            key="csv-staged-preview"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22, ease: ADMIN_EASE }}
            className="rounded-3xl bg-white border border-[#E5E1D8] shadow-[0_4px_20px_-10px_rgba(11,35,65,0.08)] overflow-hidden"
          >
          <div className="px-5 py-4 border-b border-[#EAE8E4] bg-[#FBF9F5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-[#000D21]">
                {rows.length > INLINE_PREVIEW_LIMIT
                  ? `Sample Staged Buses (Showing ${inlinePreviewRows.length} of ${rows.length})`
                  : `Staged Buses Preview (${rows.length})`}
              </h3>
              <p className="text-xs text-[#526174] mt-0.5">
                {summary.readyTotal} scheduled ({summary.addReady} add · {summary.replaceReady} replace) · {summary.skipCount} skipped · {summary.savedCount} saved · {summary.failedCount} errors.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {summary.failedCount > 0 && (
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => void runBatchImport(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#BA1A1A]/40 bg-white text-xs font-bold text-[#BA1A1A] hover:bg-[#FFDAD6]/40 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Retry Failed ({summary.failedCount})
                </button>
              )}
              <button
                type="button"
                disabled={importing || summary.readyTotal === 0}
                onClick={() => void runBatchImport(false)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#0B2341] to-[#133258] text-white text-xs font-bold hover:shadow-[0_8px_18px_-6px_rgba(252,119,40,0.35)] disabled:opacity-45 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 text-[#FC7728]" />
                {importing
                  ? `Syncing ${progress.done}/${progress.total}…`
                  : `Apply ${summary.readyTotal} Bus${summary.readyTotal === 1 ? '' : 'es'} to PostgreSQL`}
              </button>
            </div>
          </div>

          {importing && progress.total > 0 && (
            <div className="px-5 py-2.5 bg-[#FFF7F0] border-b border-[#FFDBCB]">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#A04100] mb-1">
                <span>Syncing staged bus operations to PostgreSQL (safe to navigate or go back)…</span>
                <span>
                  {progress.done}/{progress.total}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[#FFDBCB] overflow-hidden">
                <motion.div
                  className="h-full rounded-full bg-[#FC7728]"
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
                  transition={{ duration: 0.25, ease: ADMIN_EASE }}
                />
              </div>
            </div>
          )}

          <div className="p-4 space-y-3">
            {inlinePreviewRows.map((row) => (
              <CsvStagedBusCard
                key={row.rowIndex}
                row={row}
                compactPreview
                catalogStops={catalogStops}
                catalogOperators={catalogOperators}
                importing={importing}
                duplicateCheckStatus={duplicateCheckStatus}
                onChangeAction={changeRowAction}
                onToggleExpand={toggleRowExpand}
                onUpdateFields={(rowIdx, patch) =>
                  updateRowFields(rowIdx, patch, catalogOperators)
                }
                onChangeStopsText={(rowIdx, rawText) =>
                  changeRowStopsText(rowIdx, rawText, catalogStops)
                }
                onSelectCatalogStop={selectRowCatalogStop}
                onSelectCreateNewStop={selectRowCreateNewStop}
              />
            ))}

            {rows.length > INLINE_PREVIEW_LIMIT && (
              <div className="pt-2 flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => setViewAllOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl border border-[#0B2341]/25 bg-[#EFF3F7]/70 text-xs font-extrabold text-[#0B2341] hover:bg-[#EFF3F7] cursor-pointer"
                >
                  <Eye className="w-4 h-4 text-[#A04100]" />
                  View All {rows.length} Buses &amp; Edit Full List
                </button>
              </div>
            )}
          </div>
        </motion.section>
        )}
      </AnimatePresence>

      {/* Full-View Reusable Bus Review & Editor Modal */}
      <CsvAllBusesModal
        open={viewAllOpen}
        filename={filename}
        rows={rows}
        catalogStops={catalogStops}
        catalogOperators={catalogOperators}
        importing={importing}
        duplicateCheckStatus={duplicateCheckStatus}
        readyCount={summary.readyTotal}
        addCount={summary.addReady}
        replaceCount={summary.replaceReady}
        skipCount={summary.skipCount}
        onClose={() => setViewAllOpen(false)}
        onChangeAction={changeRowAction}
        onToggleExpand={toggleRowExpand}
        onUpdateFields={(rowIdx, patch) => updateRowFields(rowIdx, patch, catalogOperators)}
        onChangeStopsText={(rowIdx, rawText) => changeRowStopsText(rowIdx, rawText, catalogStops)}
        onSelectCatalogStop={selectRowCatalogStop}
        onSelectCreateNewStop={selectRowCreateNewStop}
        onBulkResolveDbMatches={bulkResolveDbMatches}
        onCommitBatch={() => void runBatchImport(false)}
      />
    </div>
  )
}
