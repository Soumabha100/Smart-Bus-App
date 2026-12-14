import { useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { CheckCircle2, Layers, ListOrdered, Trash2 } from 'lucide-react'
import { ADMIN_EASE, ADMIN_SPRING, ADMIN_TAP_SCALE } from './adminMotionConfig'

type IngestionMode = 'csv' | 'web'
type IngestionTarget = 'full_bundle' | 'routes_stops' | 'stops_cities' | 'operators'

interface QueuedBatchItem {
  id: string
  sequence: number
  kind: 'Operator' | 'Directional Route' | 'Bus Stops' | 'Bus Service'
  title: string
  detail: string
  stopsPreview?: string[]
  status: 'Auto-sequenced' | 'Needs verify'
  included: boolean
}

const SAMPLE_WB_CSV = `route_number,direction,operator,origin,destination,stop_sequence,stop_name,pickup_allowed,dropoff_allowed,fare_inr
WB-EXP-12,UP,WBTC Express,Esplanade,Bankura Gobindapur,1,Esplanade Dharmatala,true,false,320
WB-EXP-12,UP,WBTC Express,Esplanade,Bankura Gobindapur,2,Dankuni Toll Plaza,true,false,320
WB-EXP-12,UP,WBTC Express,Esplanade,Bankura Gobindapur,3,Burdwan Alisha Stand,true,true,210
WB-EXP-12,UP,WBTC Express,Esplanade,Bankura Gobindapur,4,Bankura Gobindapur Stand,false,true,320`

function parseCsvPreview(raw: string): { headers: string[]; rows: string[][] } {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  if (lines.length === 0) return { headers: [], rows: [] }

  const splitRow = (line: string): string[] => {
    const cells: string[] = []
    let cur = ''
    let inQuotes = false
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i]
      if (ch === '"') {
        inQuotes = !inQuotes
      } else if (ch === ',' && !inQuotes) {
        cells.push(cur.trim())
        cur = ''
      } else {
        cur += ch
      }
    }
    cells.push(cur.trim())
    return cells
  }

  return {
    headers: splitRow(lines[0]),
    rows: lines.slice(1).map(splitRow),
  }
}

export function AiCatalogIngestionPanel() {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const prefersReduced = useReducedMotion()

  const [mode, setMode] = useState<IngestionMode>('csv')
  const [target, setTarget] = useState<IngestionTarget>('full_bundle')
  const [dragActive, setDragActive] = useState(false)

  // CSV State
  const [csvFilename, setCsvFilename] = useState<string | null>(null)
  const [csvRaw, setCsvRaw] = useState('')
  const [csvParsed, setCsvParsed] = useState<{ headers: string[]; rows: string[][] }>({
    headers: [],
    rows: [],
  })

  // AI Web Research State
  const [webPrompt, setWebPrompt] = useState('')
  const [options, setOptions] = useState({
    inferStopSequence: true,
    deduplicateOperators: true,
    geocodeMissingCoords: false,
    webTimetableSearch: false,
  })

  // Staged Queue Pipeline State
  const [pipelineStage, setPipelineStage] = useState<'idle' | 'analysing' | 'queued'>('idle')
  const [stageStep, setStageStep] = useState(0)
  const [queue, setQueue] = useState<QueuedBatchItem[]>([])
  const [commitNotice, setCommitNotice] = useState<string | null>(null)

  const handleLoadCsvContent = (filename: string, text: string) => {
    const parsed = parseCsvPreview(text)
    setCsvFilename(filename)
    setCsvRaw(text)
    setCsvParsed(parsed)
    setCommitNotice(null)
  }

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    handleLoadCsvContent(file.name, text)
    e.target.value = ''
  }

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragActive(false)
    const file = e.dataTransfer.files?.[0]
    if (!file) return
    const text = await file.text()
    handleLoadCsvContent(file.name, text)
  }

  const buildStagedItemsFromInput = (): QueuedBatchItem[] => {
    if (mode === 'csv' && csvParsed.rows.length > 0) {
      const headers = csvParsed.headers.map((h) => h.toLowerCase())
      const routeIdx = headers.findIndex((h) => h.includes('route'))
      const dirIdx = headers.findIndex((h) => h.includes('dir'))
      const opIdx = headers.findIndex((h) => h.includes('operator'))
      const stopIdx = headers.findIndex((h) => h.includes('stop_name') || h === 'stop')
      const originIdx = headers.findIndex((h) => h.includes('origin'))
      const destIdx = headers.findIndex((h) => h.includes('dest'))

      const first = csvParsed.rows[0] ?? []
      const routeNum = (routeIdx >= 0 ? first[routeIdx] : '') || 'CSV-BATCH-01'
      const dir = (dirIdx >= 0 ? first[dirIdx] : '') || 'UP'
      const operatorName = (opIdx >= 0 ? first[opIdx] : '') || 'Detected Transit Operator'
      const origin = (originIdx >= 0 ? first[originIdx] : '') || first[stopIdx] || 'Origin Terminus'
      const dest =
        (destIdx >= 0 ? first[destIdx] : '') ||
        csvParsed.rows[csvParsed.rows.length - 1]?.[stopIdx] ||
        'Destination Terminus'

      const stops =
        stopIdx >= 0
          ? csvParsed.rows.map((r) => r[stopIdx]).filter(Boolean).slice(0, 8)
          : [`${origin} Stand`, 'Midway Transit Hub', `${dest} Terminus`]

      return [
        {
          id: 'q-op',
          sequence: 1,
          kind: 'Operator',
          title: operatorName,
          detail: `${
            options.deduplicateOperators
              ? 'Matched/normalized against existing catalog'
              : 'New operator record'
          } · 1 fleet tier`,
          status: 'Auto-sequenced',
          included: true,
        },
        {
          id: 'q-route',
          sequence: 2,
          kind: 'Directional Route',
          title: `${routeNum} (${dir}) · ${origin} -> ${dest}`,
          detail: `${csvParsed.rows.length} CSV rows parsed into directional corridor`,
          status: 'Auto-sequenced',
          included: true,
        },
        {
          id: 'q-stops',
          sequence: 3,
          kind: 'Bus Stops',
          title: `${stops.length} Ordered Stop Visits`,
          detail: options.inferStopSequence
            ? 'Ordered by stop_sequence with pickup/drop-off flags preserved'
            : 'Raw CSV stop order retained',
          stopsPreview: stops,
          status: 'Auto-sequenced',
          included: true,
        },
        {
          id: 'q-svc',
          sequence: 4,
          kind: 'Bus Service',
          title: `${operatorName} · ${routeNum}`,
          detail: 'Scheduled fare, AC metadata & daily departure calendar staged',
          status: 'Needs verify',
          included: true,
        },
      ]
    }

    const topic = webPrompt.trim() || 'Kolkata -> Purulia & Bankura WBTC/SBSTC Express Corridors'
    return [
      {
        id: 'w-op',
        sequence: 1,
        kind: 'Operator',
        title: 'WBTC / SBSTC State Express Pool',
        detail: 'Researched from West Bengal Transport schedule feeds',
        status: 'Auto-sequenced',
        included: true,
      },
      {
        id: 'w-route',
        sequence: 2,
        kind: 'Directional Route',
        title: topic.length > 52 ? `${topic.slice(0, 52)}…` : topic,
        detail: 'Structured UP/DOWN directional pairing prepared for verification',
        status: 'Auto-sequenced',
        included: true,
      },
      {
        id: 'w-stops',
        sequence: 3,
        kind: 'Bus Stops',
        title: '6 En-Route Boarding & Drop-off Hubs',
        detail: options.geocodeMissingCoords
          ? 'Districts, coordinates & terminal permissions staged'
          : 'Stop names staged without coordinates',
        stopsPreview: ['Esplanade', 'Dankuni', 'Burdwan', 'Durgapur', 'Bankura', 'Purulia'],
        status: 'Auto-sequenced',
        included: true,
      },
      {
        id: 'w-svc',
        sequence: 4,
        kind: 'Bus Service',
        title: 'Scheduled AC Express Service Bundle',
        detail: 'Ready for human review prior to backend commit',
        status: 'Needs verify',
        included: true,
      },
    ]
  }

  const handleRunAiQueue = () => {
    setCommitNotice(null)
    setPipelineStage('analysing')
    setStageStep(1)

    window.setTimeout(() => setStageStep(2), 300)
    window.setTimeout(() => setStageStep(3), 600)
    window.setTimeout(() => {
      setQueue(buildStagedItemsFromInput())
      setPipelineStage('queued')
    }, 880)
  }

  const toggleItem = (id: string) => {
    setQueue((prev) => prev.map((it) => (it.id === id ? { ...it, included: !it.included } : it)))
  }

  const canAnalyse =
    mode === 'csv'
      ? csvParsed.rows.length > 0 || csvRaw.trim().length > 0
      : webPrompt.trim().length >= 4

  const includedCount = queue.filter((q) => q.included).length

  return (
    <section
      aria-labelledby="import-heading"
      className="h-full bg-white border border-[#E5E2DC] rounded-xl p-5 shadow-[0_1px_2px_rgba(0,13,33,0.03)] flex flex-col justify-between space-y-3.5"
    >
      <div className="space-y-3.5">
        {/* Card Header */}
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[16px] font-semibold text-[#000D21]" id="import-heading">
            Import catalog data
          </h2>
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-md border border-[#E5E2DC] bg-[#FBF9F5] text-[#44474E]">
            Frontend staging
          </span>
        </div>

        {/* Underlined Tabs with Animated Sliding Indicator */}
        <div
          aria-label="Import method"
          className="border-b border-[#E5E2DC] flex items-center gap-5"
          role="tablist"
        >
          {(
            [
              { id: 'csv', label: 'Bulk CSV' },
              { id: 'web', label: 'AI Web Agent' },
            ] as const
          ).map((tab) => {
            const active = mode === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setMode(tab.id)
                  setCommitNotice(null)
                }}
                className={`relative pb-2 text-[13px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] rounded-t ${
                  active ? 'font-semibold text-[#0B2341]' : 'font-medium text-[#44474E] hover:text-[#000D21]'
                }`}
              >
                {tab.label}
                {active && (
                  <motion.span
                    layoutId="import-tab-underline"
                    transition={prefersReduced ? { duration: 0 } : ADMIN_SPRING}
                    className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#0B2341]"
                    aria-hidden="true"
                  />
                )}
              </button>
            )
          })}
        </div>

        {/* Catalog Scope Dropdown */}
        <div>
          <label
            className="block text-[12px] font-medium text-[#44474E] mb-1"
            htmlFor="catalog-scope"
          >
            Catalog scope
          </label>
          <select
            id="catalog-scope"
            value={target}
            onChange={(e) => setTarget(e.target.value as IngestionTarget)}
            className="w-full h-9 rounded-lg border border-[#E5E2DC] bg-white px-3 text-[13px] font-medium text-[#000D21] focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/10 focus:outline-none transition-colors cursor-pointer"
          >
            <option value="full_bundle">Full Bus + Route Bundle</option>
            <option value="routes_stops">Routes &amp; Stop Sequence</option>
            <option value="stops_cities">Stops &amp; Cities</option>
            <option value="operators">Operators</option>
          </select>
        </div>

        {/* Tab Workspace: Bulk CSV Drop Zone OR AI Web Agent Prompt */}
        <AnimatePresence mode="wait">
          {mode === 'csv' ? (
            <motion.div
              key="csv-mode"
              initial={prefersReduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: ADMIN_EASE }}
            >
              <motion.div
                animate={{
                  scale: dragActive && !prefersReduced ? 1.01 : 1,
                }}
                transition={ADMIN_SPRING}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragActive(true)
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                className={`border border-dashed rounded-xl px-4 py-3.5 text-center space-y-2.5 transition-colors ${
                  dragActive
                    ? 'border-[#FC7728] bg-[#FFF7F0]'
                    : 'border-[#CFCAC0] bg-[#FBF9F5]/60 hover:border-[#0B2341]/40'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileChange}
                  className="sr-only"
                  id="csv-file-input"
                />
                <p
                  className={`text-[13px] ${
                    csvFilename ? 'text-[#000D21] font-medium' : 'text-[#44474E]'
                  }`}
                >
                  {csvFilename
                    ? `Loaded: ${csvFilename} (${csvParsed.rows.length} rows, ${csvParsed.headers.length} columns)`
                    : 'Drop a formatted West Bengal transit CSV here'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <motion.button
                    type="button"
                    whileTap={{ scale: ADMIN_TAP_SCALE }}
                    onClick={() => fileInputRef.current?.click()}
                    className="h-8 px-3 rounded-lg bg-white border border-[#E5E2DC] text-[13px] font-medium text-[#000D21] hover:bg-[#FBF9F5] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                  >
                    Choose CSV
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: ADMIN_TAP_SCALE }}
                    onClick={() => handleLoadCsvContent('wb_bankura_sample.csv', SAMPLE_WB_CSV)}
                    className="h-8 px-3 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#44474E] hover:text-[#000D21] hover:bg-[#FBF9F5] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                  >
                    Load sample CSV
                  </motion.button>
                </div>
              </motion.div>
            </motion.div>
          ) : (
            <motion.div
              key="web-mode"
              initial={prefersReduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: ADMIN_EASE }}
              className="space-y-1.5"
            >
              <label
                htmlFor="ai-web-prompt"
                className="block text-[12px] font-medium text-[#44474E]"
              >
                Instruct AI Web Agent to discover &amp; structure transit data
              </label>
              <textarea
                id="ai-web-prompt"
                rows={3}
                value={webPrompt}
                onChange={(e) => setWebPrompt(e.target.value)}
                placeholder="e.g. Search official WBTC and SBSTC express routes between Kolkata (Esplanade), Bankura & Purulia; extract ordered stops and fares."
                className="w-full rounded-xl border border-[#E5E2DC] bg-[#FBF9F5]/60 p-3 text-[13px] text-[#000D21] placeholder:text-[#74777F] focus:bg-white focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/10 focus:outline-none transition-all resize-none"
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Four Labeled Checkboxes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 pt-0.5">
          {(
            [
              { key: 'inferStopSequence', label: 'Auto-sequence stops' },
              { key: 'deduplicateOperators', label: 'Match existing operators' },
              { key: 'geocodeMissingCoords', label: 'Verify hub districts' },
              { key: 'webTimetableSearch', label: 'Enrich via web search' },
            ] as const
          ).map((opt) => (
            <label
              key={opt.key}
              htmlFor={`ingestion-opt-${opt.key}`}
              className="flex items-center gap-2 text-[13px] text-[#000D21] cursor-pointer select-none"
            >
              <input
                id={`ingestion-opt-${opt.key}`}
                name={opt.key}
                type="checkbox"
                checked={options[opt.key]}
                onChange={() =>
                  setOptions((prev) => ({ ...prev, [opt.key]: !prev[opt.key] }))
                }
                className="w-4 h-4 rounded border-[#CFCAC0] accent-[#0B2341] cursor-pointer focus:ring-[#0B2341]"
              />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>

        {/* Animated Analysis Progress & Staged Queue */}
        <AnimatePresence>
          {pipelineStage === 'analysing' && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: ADMIN_EASE }}
              className="rounded-xl bg-[#FFF7F0] border border-[#FC7728]/30 px-3.5 py-2.5 space-y-2 overflow-hidden"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-[#A04100]">
                <span>AI Batch Sequence Engine Running</span>
                <span className="tabular-nums">{stageStep * 33}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-[#FFDBCB] overflow-hidden">
                <motion.div
                  className="h-full rounded-full bg-[#FC7728]"
                  initial={{ width: '10%' }}
                  animate={{ width: `${stageStep * 33}%` }}
                  transition={{ duration: 0.28, ease: ADMIN_EASE }}
                />
              </div>
            </motion.div>
          )}

          {pipelineStage === 'queued' && queue.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: ADMIN_EASE }}
              className="rounded-xl border border-[#E5E2DC] bg-[#FBF9F5] p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B2341]">
                  <ListOrdered className="w-3.5 h-3.5 text-[#FC7728]" />
                  Auto-Sequenced Queue ({includedCount}/{queue.length} selected)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setQueue([])
                    setPipelineStage('idle')
                    setCommitNotice(null)
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#44474E] hover:text-[#BA1A1A] cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Clear
                </button>
              </div>

              <div className="space-y-1.5 max-h-[180px] overflow-y-auto admin-table-scroll pr-1">
                {queue.map((item, idx) => (
                  <motion.div
                    key={item.id}
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.18, delay: idx * 0.05, ease: ADMIN_EASE }}
                    onClick={() => toggleItem(item.id)}
                    className={`rounded-lg border px-2.5 py-2 transition-colors cursor-pointer ${
                      item.included
                        ? 'bg-white border-[#E5E2DC]'
                        : 'bg-[#F5F3EF]/60 border-[#E5E2DC] opacity-60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <span className="w-5 h-5 rounded bg-[#0B2341] text-white text-[10px] font-bold inline-flex items-center justify-center shrink-0 mt-0.5">
                          {item.sequence}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#A04100]">
                              {item.kind}
                            </span>
                            <span className="text-xs font-semibold text-[#000D21] truncate">
                              {item.title}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#44474E] mt-0.5">{item.detail}</p>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          item.status === 'Auto-sequenced'
                            ? 'bg-[#DCFCE7] text-[#15803D]'
                            : 'bg-[#FFDBCB] text-[#A04100]'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {item.status}
                      </span>
                    </div>
                  </motion.div>
                ))}
              </div>

              <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[#44474E]">
                  {commitNotice ?? 'Review sequence above before committing.'}
                </span>
                <motion.button
                  type="button"
                  whileTap={{ scale: ADMIN_TAP_SCALE }}
                  disabled={includedCount === 0}
                  onClick={() =>
                    setCommitNotice(
                      `Batch of ${includedCount} staged entities ready — backend AI commit API will be wired in next phase.`,
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#A04100] text-white text-[11px] font-semibold hover:bg-[#7A3000] disabled:opacity-45 cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5" />
                  Stage Batch ({includedCount})
                </motion.button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Preview Import Action & Staging Note */}
      <div className="pt-1 space-y-1.5">
        <motion.button
          type="button"
          whileTap={{ scale: ADMIN_TAP_SCALE }}
          disabled={!canAnalyse || pipelineStage === 'analysing'}
          onClick={handleRunAiQueue}
          className="w-full h-9 rounded-lg bg-[#0B2341] text-white text-[13px] font-semibold hover:bg-[#0B2341]/92 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] focus-visible:ring-offset-1"
        >
          {pipelineStage === 'analysing'
            ? `Sequencing batch (Step ${stageStep}/3)…`
            : 'Preview import'}
        </motion.button>
        <p className="text-[12px] text-[#44474E] text-center">
          Staging leaves live records unchanged until confirmed.
        </p>
      </div>
    </section>
  )
}
