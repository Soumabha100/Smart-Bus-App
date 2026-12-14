import type { DuplicateCheckMatch } from '../types/admin'
import {
  WB_DISTRICT_CENTROIDS,
  deriveAutoRouteIdentity,
  detectOwnershipFromBusName,
  inferCoachPresetFromBusName,
  inferOperatorFromBusName,
  parseAndMatchStops,
  type CatalogOperatorOption,
  type CatalogStopOption,
  type ParsedStopMatch,
} from './smartBusAutoAssign'

export interface CsvHeaderMap {
  busName: number
  stops: number
  minFare: number
  endToEndFare: number
  firstDeparture: number
  lastDeparture: number
  frequency: number
  minutes: number
  ownership: number
  direction: number
  publicCode: number
  coachType: number
  returnTrip: number
}

export type CsvRowImportStatus = 'pending' | 'saving' | 'saved' | 'skipped' | 'error'
export type CsvRowAction = 'add' | 'replace' | 'skip'

export interface CsvBusImportRow {
  rowIndex: number
  included: boolean
  action: CsvRowAction
  publishedBusName: string
  ownership: 'Government' | 'Private'
  operatorCreateNew: boolean
  operatorId: string
  operatorName: string
  operatorServiceType: 'Government' | 'Private'
  publicRouteNumber: string
  routeId: string
  direction: string
  coachType: string
  isAc: boolean
  seatType: 'Seater' | 'Sleeper' | 'Seater + Sleeper'
  serviceCategory: string
  stopsRawText: string
  stops: ParsedStopMatch[]
  minFareInr: number
  endToEndFareInr: number
  firstDeparture: string
  lastDeparture: string
  frequencyMinMinutes: number
  typicalDurationMinutes: number
  createReturnTrip: boolean
  dbMatch?: DuplicateCheckMatch | null
  inCsvDuplicateOfRow?: number | null
  validationErrors: string[]
  expanded?: boolean
  importStatus: CsvRowImportStatus
  committedRouteId?: string
  importMessage?: string
}

export const CSV_TEMPLATE_TEXT = `bus_name,stops,minimum_fare,end_to_end_fare,first_departure,last_departure,frequency,minutes,ownership
"WBTC Express AC-31","Esplanade, Kolaghat, Contai, Digha Bus Stand",120,240,05:30,21:00,45,240,Government
"Shyamoli Paribahan Volvo","Esplanade, Barasat, Malda, Raiganj, Siliguri Tenzing Norgay",850,1350,20:00,22:30,60,660,Private
"SBSTC Asansol Fast","Esplanade, Dankuni, Burdwan, Durgapur, Asansol",110,220,06:00,20:30,30,270,Government
`

export function parseCsvMatrix(rawText: string): { headers: string[]; rows: string[][] } {
  const clean = rawText.replace(/^\uFEFF/, '')
  const records: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i]
    const next = clean[i + 1]

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"'
        i += 1
      } else if (ch === '"') {
        inQuotes = false
      } else {
        cell += ch
      }
      continue
    }

    if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(cell.trim())
      cell = ''
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim())
      if (row.some((c) => c.length > 0)) records.push(row)
      row = []
      cell = ''
      i += 1
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim())
      if (row.some((c) => c.length > 0)) records.push(row)
      row = []
      cell = ''
    } else {
      cell += ch
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim())
    if (row.some((c) => c.length > 0)) records.push(row)
  }

  if (records.length === 0) return { headers: [], rows: [] }
  return { headers: records[0], rows: records.slice(1) }
}

function normHeader(h: string): string {
  return h
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

export function detectCsvColumns(headers: string[]): CsvHeaderMap {
  const normalized = headers.map(normHeader)
  const findCol = (aliases: string[]): number => {
    for (const alias of aliases) {
      const idx = normalized.indexOf(alias)
      if (idx >= 0) return idx
    }
    return normalized.findIndex((h) => aliases.some((a) => h.includes(a)))
  }

  return {
    busName: findCol(['bus_name', 'published_bus_name', 'service_name', 'bus', 'name']),
    stops: findCol(['stops', 'route_stops', 'stop_names', 'stops_list', 'corridor', 'route']),
    minFare: findCol(['minimum_fare', 'min_fare_inr', 'min_fare', 'minfare']),
    endToEndFare: findCol([
      'end_to_end_fare',
      'end_fare',
      'max_fare',
      'standard_fare',
      'ticket_fare',
      'fare',
    ]),
    firstDeparture: findCol(['first_departure', 'first_dep', 'start_time', 'first', 'departure']),
    lastDeparture: findCol(['last_departure', 'last_dep', 'end_time', 'last']),
    frequency: findCol(['frequency_min_minutes', 'frequency_min', 'frequency_mins', 'frequency', 'freq', 'interval']),
    minutes: findCol([
      'typical_duration_minutes',
      'duration_minutes',
      'duration_mins',
      'travel_minutes',
      'minutes',
      'duration',
      'mins',
    ]),
    ownership: findCol(['ownership', 'operator_type', 'service_type', 'owner_type']),
    direction: findCol(['direction', 'dir']),
    publicCode: findCol(['public_route_number', 'route_code', 'route_number', 'code']),
    coachType: findCol(['coach_type', 'coach']),
    returnTrip: findCol(['create_return', 'return_trip', 'both_directions', 'return']),
  }
}

export function normalizeCsvTime(raw: string | undefined, fallback: string): string {
  const val = (raw ?? '').trim()
  if (!val) return fallback

  // Support 12-hour AM/PM e.g. "6:30 PM", "05:30 am"
  const ampm = val.match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?\s*(am|pm)$/i)
  if (ampm) {
    let hour = Number(ampm[1])
    const min = Number(ampm[2])
    const mer = ampm[3].toUpperCase()
    if (mer === 'PM' && hour < 12) hour += 12
    if (mer === 'AM' && hour === 12) hour = 0
    if (hour >= 0 && hour <= 23 && min >= 0 && min <= 59) {
      return `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`
    }
  }

  // Support 24-hour "6:00", "06:00", "21:30:00", "21.30"
  const hm = val.match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?$/)
  if (hm) {
    const hour = Number(hm[1])
    const min = Number(hm[2])
    if (hour >= 0 && hour <= 23 && min >= 0 && min <= 59) {
      return `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`
    }
  }

  return fallback
}

export function parseCsvInteger(raw: string | undefined): number | null {
  const val = (raw ?? '').trim()
  if (!val) return null
  const numMatch = val.replace(/,/g, '').match(/-?\d+(\.\d+)?/)
  if (!numMatch) return null
  const n = Math.round(Number(numMatch[0]))
  return Number.isFinite(n) ? n : null
}

function parseTruthy(raw: string | undefined): boolean {
  const val = (raw ?? '').trim().toLowerCase()
  return val === 'true' || val === 'yes' || val === 'y' || val === '1'
}

export function buildCsvImportRows(
  rawText: string,
  catalogOperators: CatalogOperatorOption[],
  catalogStops: CatalogStopOption[],
): { headerMap: CsvHeaderMap; headers: string[]; rows: CsvBusImportRow[] } {
  const { headers, rows: rawRows } = parseCsvMatrix(rawText)
  const headerMap = detectCsvColumns(headers)

  const cellAt = (r: string[], idx: number): string => (idx >= 0 && idx < r.length ? r[idx] : '')

  const rows: CsvBusImportRow[] = rawRows.map((r, idx) => {
    const publishedBusName = cellAt(r, headerMap.busName).trim()
    const stopsRaw = cellAt(r, headerMap.stops).trim()
    const rawOwnership = cellAt(r, headerMap.ownership).trim().toLowerCase()

    const ownership: 'Government' | 'Private' =
      rawOwnership.includes('gov')
        ? 'Government'
        : rawOwnership.includes('priv') || rawOwnership.includes('pvt')
          ? 'Private'
          : detectOwnershipFromBusName(publishedBusName)

    const op = inferOperatorFromBusName(publishedBusName, ownership, catalogOperators)
    const coach = inferCoachPresetFromBusName(publishedBusName)
    const customCoach = cellAt(r, headerMap.coachType).trim()
    const directionRaw = cellAt(r, headerMap.direction).trim().toUpperCase()
    const direction =
      directionRaw === 'DOWN'
        ? 'DOWN'
        : directionRaw === 'CIRCULAR' ||
            directionRaw.includes('BIDIR') ||
            directionRaw.includes('BI-DIR') ||
            directionRaw.includes('BOTH')
          ? 'CIRCULAR'
          : 'UP'

    const parsedStops = parseAndMatchStops(stopsRaw, catalogStops)
    const autoIdentity = deriveAutoRouteIdentity({
      busName: publishedBusName,
      ownership,
      operatorId: op.operatorId,
      originName: parsedStops[0]?.stopName,
      destinationName: parsedStops[parsedStops.length - 1]?.stopName,
      direction,
    })

    const explicitPublicCode = cellAt(r, headerMap.publicCode).trim()
    const minFareParsed = parseCsvInteger(cellAt(r, headerMap.minFare))
    const endFareParsed = parseCsvInteger(cellAt(r, headerMap.endToEndFare))
    const minFareInr = minFareParsed ?? endFareParsed ?? 120
    const endToEndFareInr = endFareParsed ?? Math.max(minFareInr, Math.round(minFareInr * 1.25))

    const firstDeparture = normalizeCsvTime(cellAt(r, headerMap.firstDeparture), '05:30')
    const lastDeparture = normalizeCsvTime(cellAt(r, headerMap.lastDeparture), '21:30')
    const freqParsed = parseCsvInteger(cellAt(r, headerMap.frequency))
    const durationParsed = parseCsvInteger(cellAt(r, headerMap.minutes))
    const frequencyMinMinutes = freqParsed && freqParsed > 0 ? freqParsed : 60
    const typicalDurationMinutes =
      durationParsed && durationParsed > 0 ? durationParsed : Math.max(45, parsedStops.length * 40)

    const validationErrors: string[] = []
    if (!publishedBusName) validationErrors.push('Missing bus name')
    if (parsedStops.length < 2) validationErrors.push('Needs at least 2 stops')
    if (minFareInr < 0) validationErrors.push('Minimum fare cannot be negative')

    return {
      rowIndex: idx + 1,
      included: validationErrors.length === 0,
      action: 'add' as CsvRowAction,
      publishedBusName,
      ownership,
      operatorCreateNew: op.createNew,
      operatorId: op.operatorId,
      operatorName: op.operatorName,
      operatorServiceType: op.serviceType,
      publicRouteNumber: explicitPublicCode || autoIdentity.publicRouteNumber,
      routeId: autoIdentity.routeId,
      direction,
      coachType: customCoach || coach.coachType,
      isAc: customCoach ? !customCoach.toLowerCase().includes('non') : coach.isAc,
      seatType: coach.seatType,
      serviceCategory: coach.serviceCategory,
      stopsRawText: stopsRaw,
      stops: parsedStops.map((s) => ({
        ...s,
        latitude: WB_DISTRICT_CENTROIDS[s.district]?.lat ?? s.latitude,
        longitude: WB_DISTRICT_CENTROIDS[s.district]?.lng ?? s.longitude,
      })),
      minFareInr,
      endToEndFareInr,
      firstDeparture,
      lastDeparture,
      frequencyMinMinutes,
      typicalDurationMinutes,
      createReturnTrip: parseTruthy(cellAt(r, headerMap.returnTrip)),
      dbMatch: null,
      inCsvDuplicateOfRow: null,
      validationErrors,
      expanded: false,
      importStatus: 'pending',
    }
  })

  return { headerMap, headers, rows: recomputeCsvRowsState(rows) }
}

export function normalizeBusIdentityKey(busName: string, direction: string): string {
  return `${busName.trim().replace(/\s+/g, ' ').toLowerCase()}::${(direction || 'UP').trim().toUpperCase()}`
}

export function recomputeCsvRowsState(rows: CsvBusImportRow[]): CsvBusImportRow[] {
  const firstSeen = new Map<string, number>()
  const activeFirstSeen = new Map<string, number>()

  return rows.map((row) => {
    const key = normalizeBusIdentityKey(row.publishedBusName, row.direction)
    let inCsvDuplicateOfRow: number | null = null
    let activeDupOfRow: number | null = null

    if (row.publishedBusName.trim()) {
      const priorRow = firstSeen.get(key)
      if (priorRow !== undefined && priorRow !== row.rowIndex) {
        inCsvDuplicateOfRow = priorRow
      } else {
        firstSeen.set(key, row.rowIndex)
      }

      if (row.action !== 'skip') {
        const priorActive = activeFirstSeen.get(key)
        if (priorActive !== undefined && priorActive !== row.rowIndex) {
          activeDupOfRow = priorActive
        } else {
          activeFirstSeen.set(key, row.rowIndex)
        }
      }
    }

    const errs: string[] = []
    if (row.action !== 'skip') {
      if (!row.publishedBusName.trim()) errs.push('Missing bus name')
      if (row.stops.length < 2) errs.push('Needs at least 2 stops')
      if (row.minFareInr < 0) errs.push('Minimum fare cannot be negative')
      if (row.action === 'add' && row.dbMatch?.matched && row.dbMatch.matchType === 'EXACT_NAME_DIRECTION') {
        errs.push(`Exists in DB (${row.dbMatch.existingRouteId}) — switch to Replace or Skip`)
      }
      if (row.action === 'replace' && (!row.dbMatch?.matched || !row.dbMatch.existingRouteId)) {
        errs.push('No matched DB route selected to replace')
      }
      if (activeDupOfRow !== null) {
        errs.push(`Duplicate of CSV row #${activeDupOfRow} — Skip or rename`)
      }
    }

    return {
      ...row,
      inCsvDuplicateOfRow,
      validationErrors: errs,
      included: row.action !== 'skip' && errs.length === 0,
    }
  })
}

export function applyDuplicateMatchesToRows(
  rows: CsvBusImportRow[],
  matches: DuplicateCheckMatch[],
): CsvBusImportRow[] {
  const byRowIndex = new Map(matches.map((m) => [m.rowIndex, m]))
  const seenKeys = new Set<string>()

  const annotated = rows.map((row) => {
    const match = byRowIndex.get(row.rowIndex) ?? null
    const key = normalizeBusIdentityKey(row.publishedBusName, row.direction)
    const alreadyInCsv = seenKeys.has(key)
    if (row.publishedBusName.trim()) seenKeys.add(key)

    let nextAction: CsvRowAction = row.action
    if (row.importStatus !== 'saved') {
      if (alreadyInCsv) {
        nextAction = 'skip'
      } else if (match?.matched && match.matchType === 'EXACT_NAME_DIRECTION') {
        // Safe default: flag exact DB matches for explicit Replace vs Skip review so zero accidental duplicates occur
        nextAction = 'skip'
      } else if (!match?.matched && row.action === 'replace') {
        nextAction = 'add'
      }
    }

    return {
      ...row,
      dbMatch: match,
      action: nextAction,
      expanded: nextAction === 'skip' ? false : Boolean(row.expanded),
    }
  })

  return recomputeCsvRowsState(annotated)
}

export function reparseRowStopsWithCatalog(
  row: CsvBusImportRow,
  rawStopsText: string,
  catalogStops: CatalogStopOption[],
): CsvBusImportRow {
  const parsedStops = parseAndMatchStops(rawStopsText, catalogStops).map((s) => ({
    ...s,
    latitude: WB_DISTRICT_CENTROIDS[s.district]?.lat ?? s.latitude,
    longitude: WB_DISTRICT_CENTROIDS[s.district]?.lng ?? s.longitude,
  }))
  const autoIdentity = deriveAutoRouteIdentity({
    busName: row.publishedBusName,
    ownership: row.ownership,
    operatorId: row.operatorId,
    originName: parsedStops[0]?.stopName,
    destinationName: parsedStops[parsedStops.length - 1]?.stopName,
    direction: row.direction,
  })
  return {
    ...row,
    stopsRawText: rawStopsText,
    stops: parsedStops,
    routeId: autoIdentity.routeId,
    typicalDurationMinutes:
      row.typicalDurationMinutes > 0
        ? row.typicalDurationMinutes
        : Math.max(45, parsedStops.length * 40),
  }
}
