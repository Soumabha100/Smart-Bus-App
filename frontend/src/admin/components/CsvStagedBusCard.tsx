import { Link } from 'react-router-dom'
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  Database,
  Pencil,
  Plus,
  RefreshCw,
} from 'lucide-react'
import { StopDbCombobox } from './StopDbCombobox'
import type { DuplicateCheckStatus } from '../context/adminCsvImportHook'
import type { CsvBusImportRow, CsvRowAction } from '../utils/csvBusParser'
import {
  COACH_PRESETS,
  type CatalogOperatorOption,
  type CatalogStopOption,
} from '../utils/smartBusAutoAssign'

export type CsvRowEditablePatch = Partial<
  Pick<
    CsvBusImportRow,
    | 'publishedBusName'
    | 'ownership'
    | 'publicRouteNumber'
    | 'direction'
    | 'coachType'
    | 'isAc'
    | 'seatType'
    | 'serviceCategory'
    | 'minFareInr'
    | 'endToEndFareInr'
    | 'firstDeparture'
    | 'lastDeparture'
    | 'frequencyMinMinutes'
    | 'typicalDurationMinutes'
  >
>

interface CsvStagedBusCardProps {
  row: CsvBusImportRow
  catalogStops: CatalogStopOption[]
  catalogOperators: CatalogOperatorOption[]
  importing: boolean
  duplicateCheckStatus?: DuplicateCheckStatus
  compactPreview?: boolean
  onChangeAction: (rowIndex: number, action: CsvRowAction) => void
  onToggleExpand: (rowIndex: number) => void
  onUpdateFields: (rowIndex: number, patch: CsvRowEditablePatch) => void
  onChangeStopsText: (rowIndex: number, rawText: string) => void
  onSelectCatalogStop: (rowIndex: number, stopIdx: number, stop: CatalogStopOption) => void
  onSelectCreateNewStop: (rowIndex: number, stopIdx: number) => void
}

export function CsvStagedBusCard({
  row,
  catalogStops,
  importing,
  duplicateCheckStatus = 'verified',
  compactPreview = false,
  onChangeAction,
  onToggleExpand,
  onUpdateFields,
  onChangeStopsText,
  onSelectCatalogStop,
  onSelectCreateNewStop,
}: CsvStagedBusCardProps) {
  const newStopsCount = row.stops.filter((s) => !s.matched).length
  const isSkipped = row.action === 'skip'
  const canReplace = Boolean(row.dbMatch?.matched && row.dbMatch.existingRouteId)
  const hasErrors = row.validationErrors.length > 0 && !isSkipped
  const originName = row.stops[0]?.stopName || 'Origin'
  const destName = row.stops[row.stops.length - 1]?.stopName || 'Destination'
  const matchType = row.dbMatch?.matchType ?? 'NONE'
  const isExactDbMatch = row.dbMatch?.matched && matchType === 'EXACT_NAME_DIRECTION'

  return (
    <div
      className={`rounded-2xl border transition-colors ${
        row.importStatus === 'error'
          ? 'border-[#BA1A1A]/45 bg-[#FFF5F5]'
          : row.importStatus === 'saved'
            ? 'border-[#16834A]/35 bg-[#F2FBF6]'
            : isSkipped
              ? 'border-[#E5E1D8] bg-[#F8F6F2]/75 opacity-80'
              : hasErrors
                ? 'border-[#FC7728] bg-[#FFF8F2]'
                : row.action === 'replace'
                  ? 'border-[#0B2341]/35 bg-[#F4F7FB]/55'
                  : 'border-[#E5E1D8] bg-white'
      }`}
    >
      {/* Top Row Header */}
      <div className="p-3.5 sm:px-4 sm:py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span
            className={`w-7 h-7 rounded-xl text-[11px] font-extrabold inline-flex items-center justify-center shrink-0 mt-0.5 ${
              isSkipped
                ? 'bg-[#EAE8E4] text-[#526174]'
                : row.action === 'replace'
                  ? 'bg-[#0B2341] text-[#FC7728]'
                  : 'bg-[#0B2341] text-white'
            }`}
          >
            {row.rowIndex}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-extrabold text-[#000D21] truncate">
                {row.publishedBusName || '(Unnamed bus)'}
              </span>
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-[#FBF9F5] border border-[#E5E1D8] text-[#0B2341]">
                {row.publicRouteNumber} · {row.direction}
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  row.ownership === 'Government'
                    ? 'bg-[#EFF3F7] text-[#0B2341]'
                    : 'bg-[#FFF3EB] text-[#A04100]'
                }`}
              >
                {row.operatorName} ({row.ownership})
              </span>

              {/* Status / Conflict Pill */}
              {row.importStatus === 'saved' ? (
                <div className="inline-flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#E3F6EC] text-[#00522C] px-2.5 py-0.5 text-[11px] font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {row.importMessage ?? 'Saved'}
                  </span>
                  {row.committedRouteId && (
                    <Link
                      to={`/admin/routes/${encodeURIComponent(row.committedRouteId)}`}
                      className="text-[11px] font-bold text-[#0B2341] hover:text-[#A04100] underline"
                    >
                      View route
                    </Link>
                  )}
                </div>
              ) : row.importStatus === 'skipped' ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#EAE8E4] text-[#526174] px-2.5 py-0.5 text-[11px] font-bold">
                  <Ban className="w-3 h-3" />
                  Skipped
                </span>
              ) : row.importStatus === 'error' ? (
                <span
                  title={row.importMessage}
                  className="inline-flex items-center gap-1 rounded-full bg-[#FFDAD6] text-[#93000A] px-2.5 py-0.5 text-[11px] font-bold max-w-[260px] truncate"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {row.importMessage ?? 'Error'}
                </span>
              ) : row.importStatus === 'saving' ? (
                <span className="rounded-full bg-[#FFF7F0] text-[#A04100] px-2.5 py-0.5 text-[11px] font-bold">
                  Saving…
                </span>
              ) : row.inCsvDuplicateOfRow ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FFDAD6] text-[#93000A] px-2.5 py-0.5 text-[11px] font-bold">
                  <AlertTriangle className="w-3 h-3" />
                  Duplicate of CSV Row #{row.inCsvDuplicateOfRow}
                </span>
              ) : row.dbMatch?.matched ? (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    isExactDbMatch
                      ? 'bg-[#FFE6D5] text-[#A04100] border border-[#FC7728]/35'
                      : 'bg-[#FFF7E6] text-[#8A5300] border border-[#F2C97D]'
                  }`}
                >
                  <Database className="w-3 h-3" />
                  {isExactDbMatch
                    ? 'Already in DB (Exact Match)'
                    : matchType === 'SAME_BUS_NAME'
                      ? 'Same Bus Name in DB'
                      : 'Same Route Code in DB'}
                </span>
              ) : duplicateCheckStatus === 'checking' ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF7F0] text-[#A04100] px-2.5 py-0.5 text-[11px] font-bold">
                  Checking DB…
                </span>
              ) : duplicateCheckStatus === 'error' && !row.dbMatch ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FFDAD6] text-[#93000A] px-2.5 py-0.5 text-[11px] font-bold">
                  DB Check Failed
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#E3F6EC] text-[#00522C] px-2.5 py-0.5 text-[11px] font-bold">
                  New Bus
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#526174] mt-1">
              <span className="inline-flex items-center gap-1 font-semibold text-[#142338]">
                {originName}
                {row.direction.toUpperCase() === 'CIRCULAR' ? (
                  <ArrowLeftRight className="w-3.5 h-3.5 text-[#FC7728]" aria-label="Bidirectional" />
                ) : (
                  <ArrowRight className="w-3 h-3 text-[#FC7728]" />
                )}
                {destName}
              </span>
              <span>·</span>
              <span>{row.stops.length} stops</span>
              {newStopsCount > 0 && (
                <span className="text-[#A04100] font-semibold">
                  (+{newStopsCount} new stops)
                </span>
              )}
              <span>·</span>
              <span className="font-mono font-bold text-[#0B2341]">
                Min ₹{row.minFareInr} / End ₹{row.endToEndFareInr}
              </span>
              <span>·</span>
              <span className="font-mono">
                {row.firstDeparture}–{row.lastDeparture} · Every {row.frequencyMinMinutes}m · {row.typicalDurationMinutes}m
              </span>
            </div>

            {/* DB Match Comparison Banner (quiet compact note when skipped, prominent when replacing/conflicting) */}
            {row.dbMatch?.matched && row.dbMatch.existingRouteId && (
              isSkipped && !row.expanded ? (
                <div className="mt-1.5 text-[11px] font-semibold text-[#526174] flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#16834A] shrink-0" />
                  <span>
                    Skipped · Matches existing DB route{' '}
                    <span className="font-mono text-[#0B2341]">{row.dbMatch.existingRouteId}</span>{' '}
                    (will not import or duplicate).
                  </span>
                </div>
              ) : (
                <div className="mt-2 rounded-xl border border-[#FC7728]/30 bg-[#FFF7F0]/80 px-3 py-2 text-[11px] text-[#142338] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="font-extrabold text-[#A04100]">DB Record:</span>
                    <span className="font-bold text-[#0B2341]">{row.dbMatch.existingBusName}</span>
                    <span className="font-mono text-[#526174]">({row.dbMatch.existingRouteId})</span>
                    <span>·</span>
                    <span>
                      {row.dbMatch.existingOperatorName} · ₹{row.dbMatch.existingMinFareInr ?? '—'} ·{' '}
                      {row.dbMatch.existingStopNames.length} stops
                    </span>
                  </div>
                  <span className="text-[10px] font-bold text-[#A04100]">
                    {row.action === 'replace'
                      ? 'Will replace this DB bus cleanly (no duplicate)'
                      : row.action === 'skip'
                        ? 'Marked to Skip — DB untouched'
                        : isExactDbMatch
                          ? 'Select Replace or Skip to avoid duplicate'
                          : 'Adding as separate route entry'}
                  </span>
                </div>
              )
            )}

            {hasErrors && (
              <div className="mt-1.5 text-[11px] font-bold text-[#BA1A1A] flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {row.validationErrors.join(' · ')}
              </div>
            )}
          </div>
        </div>

        {/* Action Segmented Control: Add | Replace | Skip + Edit Button */}
        <div className="flex flex-wrap items-center gap-2 shrink-0 lg:self-start">
          <div
            role="group"
            aria-label={`Resolution action for row ${row.rowIndex}`}
            className="inline-flex rounded-xl bg-[#FBF9F5] border border-[#E5E1D8] p-0.5"
          >
            <button
              type="button"
              disabled={importing || row.importStatus === 'saved'}
              onClick={() => onChangeAction(row.rowIndex, 'add')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                row.action === 'add'
                  ? 'bg-[#0B2341] text-white shadow-xs'
                  : 'text-[#526174] hover:text-[#0B2341]'
              }`}
            >
              <Plus className="w-3 h-3" />
              Add
            </button>

            <button
              type="button"
              disabled={importing || !canReplace || row.importStatus === 'saved'}
              title={
                canReplace
                  ? `Overwrite existing DB bus (${row.dbMatch?.existingRouteId})`
                  : 'Available when matching bus exists in PostgreSQL'
              }
              onClick={() => onChangeAction(row.rowIndex, 'replace')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                row.action === 'replace'
                  ? 'bg-[#FC7728] text-white shadow-xs'
                  : 'text-[#526174] hover:text-[#A04100]'
              }`}
            >
              <RefreshCw className="w-3 h-3" />
              Replace
            </button>

            <button
              type="button"
              disabled={importing || row.importStatus === 'saved'}
              onClick={() => onChangeAction(row.rowIndex, 'skip')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                row.action === 'skip'
                  ? 'bg-[#334155] text-white shadow-xs'
                  : 'text-[#526174] hover:text-[#000D21]'
              }`}
            >
              {row.action === 'skip' ? <Check className="w-3 h-3" /> : <Ban className="w-3 h-3" />}
              {row.action === 'skip' ? 'Skipped' : 'Skip'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => onToggleExpand(row.rowIndex)}
            aria-expanded={Boolean(row.expanded)}
            aria-label={`Edit row ${row.rowIndex}`}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
              row.expanded
                ? 'bg-[#EFF3F7] border-[#0B2341]/30 text-[#0B2341]'
                : 'bg-white border-[#E5E1D8] text-[#0B2341] hover:bg-[#F5F3EF]'
            }`}
          >
            <Pencil className="w-3.5 h-3.5 text-[#A04100]" />
            <span>{row.expanded ? 'Hide Edit' : compactPreview ? 'Edit' : 'Edit Details'}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-[#526174] transition-transform ${
                row.expanded ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {/* Shared Expandable Inline Editor */}
      {row.expanded && (
        <div className="px-4 pb-4 pt-3 border-t border-[#EAE8E4] space-y-3 bg-[#FBF9F5]/60 rounded-b-2xl">
              {/* Row 1: Identity & Coach */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
                <label className="lg:col-span-2 block">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#526174] mb-1">
                    Bus Name
                  </span>
                  <input
                    type="text"
                    disabled={importing}
                    value={row.publishedBusName}
                    onChange={(e) =>
                      onUpdateFields(row.rowIndex, { publishedBusName: e.target.value })
                    }
                    className="w-full rounded-xl border border-[#D4D6DE] bg-white px-2.5 py-1.5 text-xs font-bold text-[#000D21] focus:border-[#0B2341] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#526174] mb-1">
                    Ownership
                  </span>
                  <select
                    disabled={importing}
                    value={row.ownership}
                    onChange={(e) =>
                      onUpdateFields(row.rowIndex, {
                        ownership: e.target.value as 'Government' | 'Private',
                      })
                    }
                    className="w-full rounded-xl border border-[#D4D6DE] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#000D21] focus:border-[#0B2341] focus:outline-none"
                  >
                    <option value="Government">Government</option>
                    <option value="Private">Private</option>
                  </select>
                </label>

                <label className="block">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#526174] mb-1">
                    Route Code
                  </span>
                  <input
                    type="text"
                    disabled={importing}
                    value={row.publicRouteNumber}
                    onChange={(e) =>
                      onUpdateFields(row.rowIndex, { publicRouteNumber: e.target.value })
                    }
                    className="w-full rounded-xl border border-[#D4D6DE] bg-white px-2.5 py-1.5 text-xs font-mono font-bold text-[#0B2341] focus:border-[#0B2341] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#526174] mb-1">
                    Direction
                  </span>
                  <select
                    disabled={importing}
                    value={row.direction}
                    onChange={(e) =>
                      onUpdateFields(row.rowIndex, { direction: e.target.value })
                    }
                    className="w-full rounded-xl border border-[#D4D6DE] bg-white px-2.5 py-1.5 text-xs font-bold text-[#000D21] focus:border-[#0B2341] focus:outline-none"
                  >
                    <option value="UP">UP</option>
                    <option value="DOWN">DOWN</option>
                    <option value="CIRCULAR">CIRCULAR (↔ Both Ways)</option>
                  </select>
                </label>

                <label className="block">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#526174] mb-1">
                    Coach Type
                  </span>
                  <select
                    disabled={importing}
                    value={row.coachType}
                    onChange={(e) => {
                      const preset = COACH_PRESETS.find((p) => p.coachType === e.target.value)
                      if (preset) {
                        onUpdateFields(row.rowIndex, {
                          coachType: preset.coachType,
                          isAc: preset.isAc,
                          seatType: preset.seatType,
                          serviceCategory: preset.serviceCategory,
                        })
                      } else {
                        onUpdateFields(row.rowIndex, { coachType: e.target.value })
                      }
                    }}
                    className="w-full rounded-xl border border-[#D4D6DE] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#000D21] focus:border-[#0B2341] focus:outline-none"
                  >
                    {!COACH_PRESETS.some((p) => p.coachType === row.coachType) && (
                      <option value={row.coachType}>{row.coachType}</option>
                    )}
                    {COACH_PRESETS.map((p) => (
                      <option key={p.id} value={p.coachType}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Row 2: Fares & Timing */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                <label className="block">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#526174] mb-1">
                    Min Fare (₹)
                  </span>
                  <input
                    type="number"
                    min={0}
                    disabled={importing}
                    value={row.minFareInr}
                    onChange={(e) =>
                      onUpdateFields(row.rowIndex, {
                        minFareInr: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full rounded-xl border border-[#D4D6DE] bg-white px-2.5 py-1.5 text-xs font-bold text-[#000D21] focus:border-[#0B2341] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#526174] mb-1">
                    End Fare (₹)
                  </span>
                  <input
                    type="number"
                    min={0}
                    disabled={importing}
                    value={row.endToEndFareInr}
                    onChange={(e) =>
                      onUpdateFields(row.rowIndex, {
                        endToEndFareInr: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full rounded-xl border border-[#D4D6DE] bg-white px-2.5 py-1.5 text-xs font-bold text-[#000D21] focus:border-[#0B2341] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#526174] mb-1">
                    First Dep
                  </span>
                  <input
                    type="time"
                    disabled={importing}
                    value={row.firstDeparture}
                    onChange={(e) =>
                      onUpdateFields(row.rowIndex, { firstDeparture: e.target.value })
                    }
                    className="w-full rounded-xl border border-[#D4D6DE] bg-white px-2.5 py-1.5 text-xs font-mono text-[#000D21] focus:border-[#0B2341] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#526174] mb-1">
                    Last Dep
                  </span>
                  <input
                    type="time"
                    disabled={importing}
                    value={row.lastDeparture}
                    onChange={(e) =>
                      onUpdateFields(row.rowIndex, { lastDeparture: e.target.value })
                    }
                    className="w-full rounded-xl border border-[#D4D6DE] bg-white px-2.5 py-1.5 text-xs font-mono text-[#000D21] focus:border-[#0B2341] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#526174] mb-1">
                    Frequency (min)
                  </span>
                  <input
                    type="number"
                    min={1}
                    disabled={importing}
                    value={row.frequencyMinMinutes}
                    onChange={(e) =>
                      onUpdateFields(row.rowIndex, {
                        frequencyMinMinutes: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="w-full rounded-xl border border-[#D4D6DE] bg-white px-2.5 py-1.5 text-xs font-bold text-[#000D21] focus:border-[#0B2341] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#526174] mb-1">
                    Trip Minutes
                  </span>
                  <input
                    type="number"
                    min={1}
                    disabled={importing}
                    value={row.typicalDurationMinutes}
                    onChange={(e) =>
                      onUpdateFields(row.rowIndex, {
                        typicalDurationMinutes: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="w-full rounded-xl border border-[#D4D6DE] bg-white px-2.5 py-1.5 text-xs font-bold text-[#000D21] focus:border-[#0B2341] focus:outline-none"
                  />
                </label>
              </div>

              {/* Row 3: Stops Sequence Text Editor */}
              <label className="block">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-[#526174] mb-1">
                  Stops List (comma separated — edits auto-match PostgreSQL stops)
                </span>
                <input
                  type="text"
                  disabled={importing}
                  value={row.stopsRawText}
                  onChange={(e) => onChangeStopsText(row.rowIndex, e.target.value)}
                  placeholder="Esplanade, Kolaghat, Contai, Digha Bus Stand"
                  className="w-full rounded-xl border border-[#D4D6DE] bg-white px-3 py-2 text-xs font-medium text-[#000D21] focus:border-[#0B2341] focus:outline-none"
                />
              </label>

              {/* Row 4: Ordered Stops with DB Stop Combobox */}
              <div className="space-y-1.5">
                {row.stops.map((st, sIdx) => (
                  <div
                    key={`${row.rowIndex}-${st.localKey}-${sIdx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EAE8E4] bg-white px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 h-5 rounded-full bg-[#0B2341] text-white text-[10px] font-bold inline-flex items-center justify-center shrink-0">
                        {sIdx + 1}
                      </span>
                      <span className="font-bold text-[#000D21] truncate">{st.stopName}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          st.matched
                            ? 'bg-[#E3F6EC] text-[#00522C]'
                            : 'bg-[#FFDBCB] text-[#A04100]'
                        }`}
                      >
                        {st.matched ? `DB · ${st.district}` : `New · ${st.district}`}
                      </span>
                    </div>
                    <StopDbCombobox
                      matched={st.matched}
                      selectedStopId={st.stopId}
                      selectedStopName={st.stopName}
                      rawQuery={st.rawQuery}
                      catalogStops={catalogStops}
                      onSelectCatalogStop={(chosen) =>
                        onSelectCatalogStop(row.rowIndex, sIdx, chosen)
                      }
                      onSelectCreateNew={() => onSelectCreateNewStop(row.rowIndex, sIdx)}
                    />
                  </div>
                ))}
              </div>
        </div>
      )}
    </div>
  )
}
