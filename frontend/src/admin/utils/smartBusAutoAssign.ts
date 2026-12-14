import type { InlineStopDraft } from '../types/admin'

export interface CatalogStopOption {
  stopId: string
  stopName: string
  locality: string
  district: string
}

export interface CatalogOperatorOption {
  operatorId: string
  operatorName: string
  serviceType: 'Government' | 'Private' | string
}

export interface ParsedStopMatch {
  localKey: string
  rawQuery: string
  matched: boolean
  stopId: string
  stopName: string
  locality: string
  district: string
  latitude: number
  longitude: number
  pickupAllowed: boolean
  dropoffAllowed: boolean
  alternatives: CatalogStopOption[]
  manualOverride?: boolean
}

export const WB_DISTRICT_CENTROIDS: Record<string, { lat: number; lng: number }> = {
  Kolkata: { lat: 22.5726, lng: 88.3639 },
  Howrah: { lat: 22.5958, lng: 88.2636 },
  'North 24 Parganas': { lat: 22.7219, lng: 88.4851 },
  'South 24 Parganas': { lat: 22.1352, lng: 88.4016 },
  Hooghly: { lat: 22.9012, lng: 88.3899 },
  'Purba Bardhaman': { lat: 23.2324, lng: 87.8615 },
  'Paschim Bardhaman': { lat: 23.6739, lng: 86.9524 },
  'Purba Medinipur': { lat: 21.6266, lng: 87.5074 },
  'Paschim Medinipur': { lat: 22.4257, lng: 87.3199 },
  Birbhum: { lat: 23.6687, lng: 87.6828 },
  Bankura: { lat: 23.2313, lng: 87.0784 },
  Purulia: { lat: 23.3322, lng: 86.3616 },
  Nadia: { lat: 23.401, lng: 88.4907 },
  Murshidabad: { lat: 24.1047, lng: 88.2512 },
  Malda: { lat: 25.0108, lng: 88.1411 },
  Darjeeling: { lat: 26.7271, lng: 88.3953 },
  Jalpaiguri: { lat: 26.5435, lng: 88.7196 },
  Siliguri: { lat: 26.7271, lng: 88.3953 },
}

export interface CoachPreset {
  id: string
  label: string
  coachType: string
  isAc: boolean
  seatType: 'Seater' | 'Sleeper' | 'Seater + Sleeper'
  serviceCategory: string
}

export const COACH_PRESETS: CoachPreset[] = [
  { id: 'ac-seater', label: 'AC Seater', coachType: 'AC Seater', isAc: true, seatType: 'Seater', serviceCategory: 'Express' },
  { id: 'volvo-ac', label: 'Volvo AC', coachType: 'Volvo AC Seater', isAc: true, seatType: 'Seater', serviceCategory: 'Express' },
  { id: 'ac-sleeper', label: 'AC Sleeper', coachType: 'AC Sleeper', isAc: true, seatType: 'Sleeper', serviceCategory: 'Express' },
  { id: 'non-ac-exp', label: 'Non-AC Express', coachType: 'Non-AC Express', isAc: false, seatType: 'Seater', serviceCategory: 'Express' },
  { id: 'city-bus', label: 'City / Mini', coachType: 'City Service', isAc: false, seatType: 'Seater', serviceCategory: 'City Bus' },
]

export function toSlug(raw: string, fallback = 'BUS', maxLen = 24): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  const out = cleaned || fallback
  return out.slice(0, maxLen)
}

export function shortStopCode(stopName: string): string {
  const words = stopName
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w && !['BUS', 'STAND', 'TERMINUS', 'MORE', 'CROSSING', 'GATE'].includes(w))
  if (words.length === 0) return 'STP'
  if (words[0].length >= 3) return words[0].slice(0, 3)
  return words.join('').slice(0, 3)
}

export function detectOwnershipFromBusName(busName: string): 'Government' | 'Private' {
  const lower = busName.toLowerCase()
  if (/\b(wbtc|sbstc|nbstc|ctc|cstc|govt|government|state transport)\b/.test(lower)) {
    return 'Government'
  }
  return 'Private'
}

export function inferOperatorFromBusName(
  busName: string,
  ownership: 'Government' | 'Private',
  operators: CatalogOperatorOption[],
): { createNew: boolean; operatorId: string; operatorName: string; serviceType: 'Government' | 'Private' } {
  const lower = busName.toLowerCase().trim()

  const keywordMap: Array<{ pattern: RegExp; id: string }> = [
    { pattern: /\b(wbtc|ctc|cstc)\b/, id: 'OP_WBTC' },
    { pattern: /\bsbstc\b/, id: 'OP_SBSTC' },
    { pattern: /\bnbstc\b/, id: 'OP_NBSTC' },
    { pattern: /\bshyamoli\b/, id: 'OP_PVT_SHYAMOLI' },
    { pattern: /\bgreen\s*line\b|\bgreenline\b/, id: 'OP_PVT_GREENLINE' },
    { pattern: /\broyal\s*cruiser\b/, id: 'OP_PVT_ROYALCRUISER' },
    { pattern: /\bcityflo\b/, id: 'OP_PVT_CITYFLO' },
    { pattern: /\bmini(bus)?\b/, id: 'OP_KOL_MINI' },
  ]

  for (const entry of keywordMap) {
    if (entry.pattern.test(lower)) {
      const found = operators.find((op) => op.operatorId === entry.id)
      if (found) {
        return {
          createNew: false,
          operatorId: found.operatorId,
          operatorName: found.operatorName,
          serviceType: found.serviceType === 'Government' ? 'Government' : 'Private',
        }
      }
    }
  }

  // Match existing catalog operator names safely (exact match, or alphabetic brand prefix >= 4 chars; never hijack by short route numbers like "3" or "AC-2")
  if (lower.length >= 2) {
    const isRouteNumberLike = (val: string) => /^[a-z]{0,4}[-/]?\d+[a-z]?$/i.test(val.trim())
    const exactOrContains = operators.find((op) => {
      const opLower = op.operatorName.toLowerCase().trim()
      if (!opLower) return false
      if (opLower === lower) return true
      if (opLower.length < 4 || isRouteNumberLike(opLower)) return false
      const firstWord = opLower.split(/\s+/)[0]
      return (
        (!/\d/.test(opLower) && lower.includes(opLower)) ||
        (firstWord.length >= 4 && !/\d/.test(firstWord) && new RegExp(`\\b${firstWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(lower))
      )
    })
    if (exactOrContains) {
      return {
        createNew: false,
        operatorId: exactOrContains.operatorId,
        operatorName: exactOrContains.operatorName,
        serviceType: exactOrContains.serviceType === 'Government' ? 'Government' : 'Private',
      }
    }
  }

  // Auto-generate clean distinct ID using GOV_ vs PVT_ prefix
  const brandSlug = toSlug(busName || (ownership === 'Government' ? 'WB_STATE' : 'WB_PRIVATE'), 'LINE', 18)
  const prefix = ownership === 'Government' ? 'GOV' : 'PVT'
  return {
    createNew: true,
    operatorId: `${prefix}_${brandSlug}`,
    operatorName: busName.trim() || (ownership === 'Government' ? 'WB State Express' : 'Private Express Line'),
    serviceType: ownership,
  }
}

export function inferCoachPresetFromBusName(busName: string): CoachPreset {
  const lower = busName.toLowerCase()
  if (lower.includes('sleeper')) return COACH_PRESETS[2]
  if (lower.includes('volvo') || lower.includes('b11r') || lower.includes('b8r')) return COACH_PRESETS[1]
  if (lower.includes('non-ac') || lower.includes('non ac') || lower.includes('ordinary')) return COACH_PRESETS[3]
  if (lower.includes('mini') || /\b\d+[a-z]?\/\d+\b/.test(lower) || lower.includes('city')) return COACH_PRESETS[4]
  return COACH_PRESETS[0]
}

export function deriveAutoRouteIdentity(params: {
  busName: string
  ownership: 'Government' | 'Private'
  operatorId: string
  originName?: string
  destinationName?: string
  direction: string
}): { publicRouteNumber: string; routeId: string } {
  const name = params.busName.trim()
  // Extract an explicit route code like GL-03, 3C/1, S-12, KB-16, AC-9, 205 if present in Bus Name
  const codeMatch = name.match(/\b([A-Za-z]{1,4}[-/]\d+[A-Za-z]?|\d{1,3}[A-Za-z]?\/\d+|\d{2,3}[A-Za-z]?)\b/)
  const origCode = shortStopCode(params.originName || 'ORI')
  const destCode = shortStopCode(params.destinationName || 'DST')
  const opTag = params.operatorId.replace(/^OP_(PVT_|GOV_)?/, '').slice(0, 6) || (params.ownership === 'Government' ? 'GOV' : 'PVT')

  const publicRouteNumber = codeMatch
    ? codeMatch[1].toUpperCase()
    : `${opTag}-${origCode}-${destCode}`

  const tierPrefix = params.ownership === 'Government' ? 'GOV' : 'PVT'
  const dirCode = toSlug(params.direction || 'UP', 'UP', 6)
  const routeId = `RT_${tierPrefix}_${toSlug(publicRouteNumber, 'EXP', 20)}_${dirCode}`

  return { publicRouteNumber, routeId }
}

function normalizeText(v: string): string {
  return v
    .toLowerCase()
    .replace(/chowrastha/g, 'chowrasta')
    .replace(/\brd\.?\b/g, 'road')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function scoreStopCandidate(queryNorm: string, stop: CatalogStopOption): number {
  const q = normalizeText(queryNorm)
  const nameNorm = normalizeText(stop.stopName)
  const locNorm = normalizeText(stop.locality)
  if (!q) return 0
  if (nameNorm === q) return 100
  if (nameNorm.startsWith(q)) return 85
  if (locNorm === q) return 75
  if (nameNorm.includes(q)) return 65
  if (locNorm.includes(q)) return 50
  const tokens = q.split(' ')
  if (tokens.length > 1 && tokens.every((t) => nameNorm.includes(t) || locNorm.includes(t))) {
    return 55
  }
  return 0
}

function splitStopTokens(raw: string, catalogStops: CatalogStopOption[]): string[] {
  const trimmed = raw.trim().replace(/\.+$/, '').trim()
  if (!trimmed) return []

  // Explicit separators take priority (commas, arrows, semicolons, newlines)
  if (/[,;\n→]|->/.test(trimmed)) {
    return trimmed
      .split(/[,;\n→]|->/)
      .map((s) => s.trim().replace(/\.+$/, '').trim())
      .filter(Boolean)
  }

  // Smart space-separated phrase matching using longest known stop/locality phrases
  const words = trimmed.split(/\s+/).filter(Boolean)
  if (words.length <= 1) return words

  const knownPhrases = new Set<string>()
  for (const s of catalogStops) {
    const n = normalizeText(s.stopName)
    if (n.length >= 3) knownPhrases.add(n)
    const l = normalizeText(s.locality)
    if (l.length >= 3) knownPhrases.add(l)
  }

  const tokens: string[] = []
  let i = 0
  while (i < words.length) {
    let matchedLen = 0
    for (let len = Math.min(4, words.length - i); len >= 2; len -= 1) {
      const candidate = normalizeText(words.slice(i, i + len).join(' '))
      if (knownPhrases.has(candidate)) {
        matchedLen = len
        break
      }
    }
    if (matchedLen > 0) {
      tokens.push(words.slice(i, i + matchedLen).join(' '))
      i += matchedLen
    } else {
      tokens.push(words[i])
      i += 1
    }
  }
  return tokens
}

export function parseAndMatchStops(rawInput: string, catalogStops: CatalogStopOption[]): ParsedStopMatch[] {
  const tokens = splitStopTokens(rawInput, catalogStops)

  return tokens.map((token, idx) => {
    const qNorm = normalizeText(token)
    const ranked = catalogStops
      .map((s) => ({ stop: s, score: scoreStopCandidate(qNorm, s) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)

    const best = ranked[0]?.stop
    const alternatives = ranked.slice(0, 5).map((r) => r.stop)

    if (best) {
      return {
        localKey: `${idx}-${best.stopId}`,
        rawQuery: token,
        matched: true,
        stopId: best.stopId,
        stopName: best.stopName,
        locality: best.locality,
        district: best.district,
        latitude: WB_DISTRICT_CENTROIDS[best.district]?.lat ?? 22.5726,
        longitude: WB_DISTRICT_CENTROIDS[best.district]?.lng ?? 88.3639,
        pickupAllowed: true,
        dropoffAllowed: true,
        alternatives,
      }
    }

    const districtMatch = Object.keys(WB_DISTRICT_CENTROIDS).find(
      (d) => normalizeText(d) === qNorm || qNorm.includes(normalizeText(d)),
    ) ?? 'Kolkata'
    const coords = WB_DISTRICT_CENTROIDS[districtMatch] ?? { lat: 22.5726, lng: 88.3639 }

    return {
      localKey: `${idx}-new-${toSlug(token, 'STOP', 16)}`,
      rawQuery: token,
      matched: false,
      stopId: `NEW_STP_${toSlug(token, 'STOP', 20)}`,
      stopName: token,
      locality: token,
      district: districtMatch,
      latitude: coords.lat,
      longitude: coords.lng,
      pickupAllowed: true,
      dropoffAllowed: true,
      alternatives: [],
    }
  })
}

export function buildInlineStopDrafts(rows: ParsedStopMatch[]): InlineStopDraft[] {
  const seen = new Set<string>()
  const drafts: InlineStopDraft[] = []
  for (const row of rows) {
    if (row.matched || seen.has(row.stopId)) continue
    seen.add(row.stopId)
    drafts.push({
      stopId: row.stopId,
      stopName: row.stopName.trim(),
      locality: row.locality.trim() || row.stopName.trim(),
      district: row.district.trim() || 'Kolkata',
      state: 'West Bengal',
      latitude: row.latitude,
      longitude: row.longitude,
      cityIds: [],
    })
  }
  return drafts
}
