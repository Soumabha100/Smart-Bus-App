import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUp,
  BusFront,
  Check,
  ChevronDown,
  Clock,
  FileSpreadsheet,
  IndianRupee,
  MapPin,
  Plus,
  Repeat,
  Save,
  Search,
  Sparkles,
  SlidersHorizontal,
  Trash2,
  Wand2,
} from 'lucide-react'
import { adminApi, AdminApiError } from '../api/adminApi'
import { ConflictResolveModal } from '../components/AdminDialogs'
import { AdminShell } from '../components/AdminShell'
import { ADMIN_EASE } from '../components/adminMotionConfig'
import { CustomFieldsSection } from '../components/CustomFieldsSection'
import { StopDbCombobox } from '../components/StopDbCombobox'
import { CsvBulkBusImporter } from '../components/CsvBulkBusImporter'
import { useAdminCsvImport } from '../context/adminCsvImportHook'
import type { ComposeServiceResult, DuplicateCheckMatch, ResourceRecordResponse } from '../types/admin'
import {
  COACH_PRESETS,
  WB_DISTRICT_CENTROIDS,
  buildInlineStopDrafts,
  deriveAutoRouteIdentity,
  detectOwnershipFromBusName,
  inferCoachPresetFromBusName,
  inferOperatorFromBusName,
  parseAndMatchStops,
  toSlug,
  type CatalogOperatorOption,
  type CatalogStopOption,
  type ParsedStopMatch,
} from '../utils/smartBusAutoAssign'

export function BusServiceComposerPage() {
  const { id: routeIdParam } = useParams()
  const [searchParams] = useSearchParams()
  const duplicateFromId = searchParams.get('duplicate')
  const isEditMode = Boolean(routeIdParam)
  const preloadKey = routeIdParam ?? duplicateFromId ?? null

  const {
    data: preloadedService,
    isLoading: loadingSvc,
    refetch: refetchPreloaded,
  } = useQuery({
    queryKey: ['admin-compose-preload', preloadKey],
    queryFn: () => adminApi.getRecord('bus_services', preloadKey!),
    enabled: Boolean(preloadKey),
  })

  const { data: preloadedRoute, isLoading: loadingRte } = useQuery({
    queryKey: ['admin-compose-preload-route', preloadKey],
    queryFn: () => adminApi.getRecord('bus_routes', preloadKey!),
    enabled: Boolean(preloadKey),
  })

  if (preloadKey && (loadingSvc || loadingRte)) {
    return (
      <AdminShell breadcrumb={isEditMode ? `Edit Bus · ${routeIdParam}` : 'Add Bus'}>
        <div className="p-8 text-sm text-[#44474E]">Loading bus catalog record…</div>
      </AdminShell>
    )
  }

  return (
    <BusServiceComposerInner
      key={
        preloadKey
          ? `${preloadKey}:${preloadedService?.revision ?? 0}:${preloadedRoute?.revision ?? 0}`
          : 'new'
      }
      routeIdParam={routeIdParam}
      duplicateFromId={duplicateFromId}
      isEditMode={isEditMode}
      preloadedService={preloadedService ?? null}
      preloadedRoute={preloadedRoute ?? null}
      refetchPreloaded={refetchPreloaded}
    />
  )
}

function BusServiceComposerInner({
  routeIdParam,
  duplicateFromId,
  isEditMode,
  preloadedService,
  preloadedRoute,
  refetchPreloaded,
}: {
  routeIdParam?: string
  duplicateFromId: string | null
  isEditMode: boolean
  preloadedService: ResourceRecordResponse | null
  preloadedRoute: ResourceRecordResponse | null
  refetchPreloaded: () => Promise<unknown>
}) {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const csvImport = useAdminCsvImport()

  const nextKeyCounter = useRef(1)
  const svc = preloadedService?.data ?? {}
  const rte = preloadedRoute?.data ?? {}

  const { data: operatorsData } = useQuery({
    queryKey: ['admin-ref-operators'],
    queryFn: () => adminApi.listResource('bus_operators', { size: 200 }),
  })
  const { data: allStopsItems } = useQuery({
    queryKey: ['admin-ref-stops-all'],
    queryFn: async () => {
      const first = await adminApi.listResource('bus_stops', { page: 0, size: 100 })
      if (first.totalPages <= 1) return first.items
      const rest = await Promise.all(
        Array.from({ length: Math.min(first.totalPages - 1, 15) }, (_, idx) =>
          adminApi.listResource('bus_stops', { page: idx + 1, size: 100 }),
        ),
      )
      return [...first.items, ...rest.flatMap((r) => r.items)]
    },
    staleTime: 60_000,
  })

  const catalogOperators = useMemo<CatalogOperatorOption[]>(
    () =>
      (operatorsData?.items ?? []).map((op) => ({
        operatorId: String(op.operator_id ?? ''),
        operatorName: String(op.operator_name ?? ''),
        serviceType: String(op.service_type ?? 'Private'),
      })),
    [operatorsData],
  )

  const catalogStops = useMemo<CatalogStopOption[]>(
    () =>
      (allStopsItems ?? []).map((st) => ({
        stopId: String(st.stop_id ?? ''),
        stopName: String(st.stop_name ?? ''),
        locality: st.locality ? String(st.locality) : '',
        district: st.district ? String(st.district) : 'Kolkata',
      })),
    [allStopsItems],
  )

  // Core Smart Form Fields
  const initialStops = useMemo<ParsedStopMatch[]>(
    () =>
      (preloadedService?.relationships?.stops ?? []).map((rs, idx) => ({
        localKey: `${idx}-${String(rs.stop_id)}`,
        rawQuery: String(rs.stop_name ?? rs.stop_id),
        matched: true,
        stopId: String(rs.stop_id),
        stopName: String(rs.stop_name ?? rs.stop_id),
        locality: rs.locality ? String(rs.locality) : '',
        district: rs.district ? String(rs.district) : 'Kolkata',
        latitude: 22.5726,
        longitude: 88.3639,
        pickupAllowed: Boolean(rs.pickup_allowed ?? true),
        dropoffAllowed: Boolean(rs.dropoff_allowed ?? true),
        alternatives: [],
      })),
    [preloadedService],
  )

  const urlMode = searchParams.get('mode')
  const entryMode: 'single' | 'csv' =
    isEditMode || duplicateFromId
      ? 'single'
      : urlMode === 'csv'
        ? 'csv'
        : urlMode === 'single'
          ? 'single'
          : csvImport.importing || csvImport.rows.length > 0
            ? 'csv'
            : 'single'

  const setEntryMode = (nextMode: 'single' | 'csv') => {
    if (!isEditMode && !duplicateFromId) {
      setSearchParams(
        (prev) => {
          const updated = new URLSearchParams(prev)
          updated.set('mode', nextMode)
          return updated
        },
        { replace: true },
      )
    }
  }

  const [publishedBusName, setPublishedBusName] = useState(
    preloadedService
      ? String(svc.published_bus_name ?? '') + (duplicateFromId ? ' (Copy)' : '')
      : '',
  )
  const [ownership, setOwnership] = useState<'Government' | 'Private'>(() =>
    preloadedService
      ? detectOwnershipFromBusName(String(svc.published_bus_name ?? ''))
      : 'Private',
  )
  const [ownershipManual, setOwnershipManual] = useState(false)

  // Smart Stops Input + Sequenced List
  const [stopsRawText, setStopsRawText] = useState(() =>
    initialStops.map((s) => s.stopName).join(', '),
  )
  const [orderedStops, setOrderedStops] = useState<ParsedStopMatch[]>(initialStops)
  const [stopPickerSearch, setStopPickerSearch] = useState('')

  // Fare & Schedule (User Focus)
  const [minFareInr, setMinFareInr] = useState<number>(
    svc.min_fare_inr !== undefined ? Number(svc.min_fare_inr) : 120,
  )
  const [standardFareInr, setStandardFareInr] = useState<number>(
    svc.min_fare_inr !== undefined ? Math.round(Number(svc.min_fare_inr) * 1.25) : 180,
  )
  const [firstDeparture, setFirstDeparture] = useState(
    String(svc.first_departure ?? '05:30').slice(0, 5),
  )
  const [lastDeparture, setLastDeparture] = useState(
    String(svc.last_departure ?? '21:30').slice(0, 5),
  )
  const [frequencyMin, setFrequencyMin] = useState<number>(
    Number(svc.frequency_min_minutes ?? 60),
  )
  const [createReturnTrip, setCreateReturnTrip] = useState(false)

  // Auto-Assigned & Advanced Overrides
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [manualOperatorId, setManualOperatorId] = useState<string>(
    svc.operator_id ? String(svc.operator_id) : '',
  )
  const [manualPublicCode, setManualPublicCode] = useState<string>(
    rte.public_route_number ? String(rte.public_route_number) : '',
  )
  const [direction, setDirection] = useState(() => {
    const raw = String(rte.direction ?? 'UP').trim().toUpperCase()
    return raw === 'DOWN' || raw === 'CIRCULAR' ? raw : 'UP'
  })
  const [coachPresetId, setCoachPresetId] = useState<string>(() => {
    if (!svc.coach_type) return 'ac-seater'
    const c = String(svc.coach_type).toLowerCase()
    if (c.includes('sleeper')) return 'ac-sleeper'
    if (c.includes('volvo')) return 'volvo-ac'
    if (!svc.is_ac) return 'non-ac-exp'
    return 'ac-seater'
  })
  const [coachType, setCoachType] = useState(String(svc.coach_type ?? 'AC Seater'))
  const [isAc, setIsAc] = useState(svc.is_ac !== undefined ? Boolean(svc.is_ac) : true)
  const [seatType, setSeatType] = useState(String(svc.seat_type ?? 'Seater'))
  const [serviceCategory, setServiceCategory] = useState(String(rte.service_category ?? 'Express'))
  const [durationOverride, setDurationOverride] = useState<number | null>(
    svc.typical_duration_minutes !== undefined ? Number(svc.typical_duration_minutes) : null,
  )
  const [calendarId, setCalendarId] = useState(String(svc.calendar_id ?? 'CAL_DAILY'))
  const [verificationStatus, setVerificationStatus] = useState(
    String(svc.verification_status ?? 'VERIFIED'),
  )
  const [sourceId, setSourceId] = useState(String(svc.source_id ?? 'ADMIN_CONSOLE'))
  const [customFields, setCustomFields] = useState<Record<string, unknown>>(
    preloadedService?.customValues ?? {},
  )

  // Save & Revision State
  const [expectedServiceRev, setExpectedServiceRev] = useState<number | null>(
    isEditMode && preloadedService ? preloadedService.revision : null,
  )
  const [expectedRouteRev, setExpectedRouteRev] = useState<number | null>(
    isEditMode && preloadedRoute ? preloadedRoute.revision : null,
  )
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveResults, setSaveResults] = useState<ComposeServiceResult[]>([])
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [conflictState, setConflictState] = useState<{
    open: boolean
    message: string
    currentRevision?: number
    currentState?: Record<string, unknown>
  }>({ open: false, message: '' })

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (entryMode === 'single' && dirty && saveResults.length === 0) e.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [entryMode, dirty, saveResults])

  // Automated Operator & Route ID Derivation
  const autoOperator = useMemo(() => {
    if (manualOperatorId) {
      const found = catalogOperators.find((o) => o.operatorId === manualOperatorId)
      if (found) {
        return {
          createNew: false,
          operatorId: found.operatorId,
          operatorName: found.operatorName,
          serviceType: found.serviceType === 'Government' ? ('Government' as const) : ('Private' as const),
        }
      }
    }
    return inferOperatorFromBusName(publishedBusName, ownership, catalogOperators)
  }, [manualOperatorId, catalogOperators, publishedBusName, ownership])

  const autoIdentity = useMemo(
    () =>
      deriveAutoRouteIdentity({
        busName: publishedBusName,
        ownership,
        operatorId: autoOperator.operatorId,
        originName: orderedStops[0]?.stopName,
        destinationName: orderedStops[orderedStops.length - 1]?.stopName,
        direction,
      }),
    [publishedBusName, ownership, autoOperator.operatorId, orderedStops, direction],
  )

  const effectivePublicCode = manualPublicCode.trim() || autoIdentity.publicRouteNumber
  const [singleDuplicateState, setSingleDuplicateState] = useState<{
    queryKey: string
    match: DuplicateCheckMatch | null
  }>({ queryKey: '', match: null })
  const [checkingSingleDuplicate, setCheckingSingleDuplicate] = useState(false)

  const trimmedBusName = publishedBusName.trim()
  const activeDupQueryKey = `${trimmedBusName}::${direction}::${effectivePublicCode}`
  const singleDuplicateMatch =
    !isEditMode &&
    entryMode === 'single' &&
    trimmedBusName.length >= 2 &&
    singleDuplicateState.queryKey === activeDupQueryKey
      ? singleDuplicateState.match
      : null

  useEffect(() => {
    if (isEditMode || entryMode !== 'single' || trimmedBusName.length < 2) {
      return
    }
    let cancelled = false
    const timer = window.setTimeout(async () => {
      setCheckingSingleDuplicate(true)
      try {
        const res = await adminApi.checkBulkBusDuplicates([
          {
            rowIndex: 1,
            busName: trimmedBusName,
            direction,
            publicRouteNumber: effectivePublicCode,
          },
        ])
        if (!cancelled) {
          const hit = res[0]
          setSingleDuplicateState({
            queryKey: activeDupQueryKey,
            match: hit?.matched ? hit : null,
          })
        }
      } catch {
        if (!cancelled) {
          setSingleDuplicateState({ queryKey: activeDupQueryKey, match: null })
        }
      } finally {
        if (!cancelled) setCheckingSingleDuplicate(false)
      }
    }, 320)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [isEditMode, entryMode, trimmedBusName, direction, effectivePublicCode, activeDupQueryKey])
  const effectiveDuration =
    durationOverride ?? Math.max(45, orderedStops.length * 40)
  const effectiveViaSummary =
    orderedStops.length > 2
      ? orderedStops
          .slice(1, -1)
          .map((s) => s.stopName)
          .join(' - ')
      : orderedStops.map((s) => s.stopName).join(' - ')

  const filteredQuickStops = useMemo(() => {
    const q = stopPickerSearch.trim().toLowerCase()
    const list = q
      ? catalogStops.filter(
          (s) =>
            s.stopName.toLowerCase().includes(q) ||
            s.locality.toLowerCase().includes(q) ||
            s.district.toLowerCase().includes(q),
        )
      : catalogStops
    return list.slice(0, 24)
  }, [catalogStops, stopPickerSearch])

  const handleBusNameChange = (value: string) => {
    setPublishedBusName(value)
    setDirty(true)
    if (!ownershipManual && !isEditMode) {
      setOwnership(detectOwnershipFromBusName(value))
    }
    if (!isEditMode) {
      const inferred = inferCoachPresetFromBusName(value)
      setCoachPresetId(inferred.id)
      setCoachType(inferred.coachType)
      setIsAc(inferred.isAc)
      setSeatType(inferred.seatType)
      setServiceCategory(inferred.serviceCategory)
    }
  }

  const handleApplySmartStopsText = (rawText: string) => {
    setStopsRawText(rawText)
    setDirty(true)
    const parsed = parseAndMatchStops(rawText, catalogStops)
    setOrderedStops((prev) => {
      const manualByQuery = new Map<string, ParsedStopMatch>()
      for (const item of prev) {
        if (item.manualOverride) {
          manualByQuery.set(item.rawQuery.trim().toLowerCase(), item)
        }
      }
      return parsed.map((row) => {
        const preserved = manualByQuery.get(row.rawQuery.trim().toLowerCase())
        return preserved ?? row
      })
    })
  }

  const handleAppendCatalogStop = (st: CatalogStopOption) => {
    setDirty(true)
    nextKeyCounter.current += 1
    const nextRow: ParsedStopMatch = {
      localKey: `picked-${nextKeyCounter.current}-${st.stopId}`,
      rawQuery: st.stopName,
      matched: true,
      stopId: st.stopId,
      stopName: st.stopName,
      locality: st.locality,
      district: st.district,
      latitude: WB_DISTRICT_CENTROIDS[st.district]?.lat ?? 22.5726,
      longitude: WB_DISTRICT_CENTROIDS[st.district]?.lng ?? 88.3639,
      pickupAllowed: true,
      dropoffAllowed: true,
      alternatives: [],
    }
    setOrderedStops((prev) => {
      const next = [...prev, nextRow]
      setStopsRawText(next.map((r) => r.stopName).join(', '))
      return next
    })
  }

  const moveStop = (index: number, delta: -1 | 1) => {
    const target = index + delta
    if (target < 0 || target >= orderedStops.length) return
    setDirty(true)
    setOrderedStops((prev) => {
      const copy = [...prev]
      const [moved] = copy.splice(index, 1)
      copy.splice(target, 0, moved)
      return copy
    })
  }

  const removeStop = (index: number) => {
    setDirty(true)
    setOrderedStops((prev) => prev.filter((_, i) => i !== index))
  }

  const selectStopAlternative = (rowIdx: number, alt: CatalogStopOption) => {
    setDirty(true)
    setOrderedStops((prev) =>
      prev.map((r, i) =>
        i === rowIdx
          ? {
              ...r,
              matched: true,
              manualOverride: true,
              stopId: alt.stopId,
              stopName: alt.stopName,
              locality: alt.locality,
              district: alt.district,
              latitude: WB_DISTRICT_CENTROIDS[alt.district]?.lat ?? 22.5726,
              longitude: WB_DISTRICT_CENTROIDS[alt.district]?.lng ?? 88.3639,
            }
          : r,
      ),
    )
  }

  const switchRowToCreateNew = (rowIdx: number) => {
    setDirty(true)
    setOrderedStops((prev) =>
      prev.map((r, i) => {
        if (i !== rowIdx) return r
        const baseName = r.rawQuery || r.stopName
        const dist = 'Kolkata'
        const coords = WB_DISTRICT_CENTROIDS[dist]
        return {
          ...r,
          matched: false,
          manualOverride: true,
          stopId: `NEW_STP_${toSlug(baseName, 'STOP', 20)}`,
          stopName: baseName,
          locality: r.locality && r.locality !== r.stopName ? '' : baseName,
          district: dist,
          latitude: coords.lat,
          longitude: coords.lng,
        }
      }),
    )
  }

  const updateUnmatchedStopField = (
    rowIdx: number,
    patch: Partial<Pick<ParsedStopMatch, 'stopName' | 'locality'>>,
  ) => {
    setDirty(true)
    setOrderedStops((prev) =>
      prev.map((r, i) => {
        if (i !== rowIdx) return r
        const nextName = patch.stopName !== undefined ? patch.stopName : r.stopName
        return {
          ...r,
          ...patch,
          manualOverride: true,
          stopId: `NEW_STP_${toSlug(nextName || r.rawQuery, 'STOP', 20)}`,
        }
      }),
    )
  }

  const updateUnmatchedDistrict = (rowIdx: number, district: string) => {
    const coords = WB_DISTRICT_CENTROIDS[district] ?? { lat: 22.5726, lng: 88.3639 }
    setDirty(true)
    setOrderedStops((prev) =>
      prev.map((r, i) =>
        i === rowIdx ? { ...r, manualOverride: true, district, latitude: coords.lat, longitude: coords.lng } : r,
      ),
    )
  }

  const applyQuickTemplate = (preset: {
    busName: string
    stops: string
    minFare: number
    stdFare: number
    first: string
    last: string
    freq: number
  }) => {
    handleBusNameChange(preset.busName)
    handleApplySmartStopsText(preset.stops)
    setMinFareInr(preset.minFare)
    setStandardFareInr(preset.stdFare)
    setFirstDeparture(preset.first)
    setLastDeparture(preset.last)
    setFrequencyMin(preset.freq)
    setErrorMsg(null)
  }

  const resetForNextBus = () => {
    setPublishedBusName('')
    setStopsRawText('')
    setOrderedStops([])
    setManualPublicCode('')
    setDurationOverride(null)
    setErrorMsg(null)
    setFieldErrors({})
    setDirty(false)
  }

  const submitBus = async (addAnotherAfter: boolean) => {
    setErrorMsg(null)
    setFieldErrors({})

    if (!publishedBusName.trim()) {
      setErrorMsg('Please enter a Bus Name (for example: "WBTC AC Express" or "Shyamoli Volvo").')
      return
    }
    if (orderedStops.length < 2) {
      setErrorMsg('Please enter or select at least 2 stops along the route.')
      return
    }
    if (minFareInr < 0) {
      setErrorMsg('Minimum fare cannot be negative.')
      return
    }

    setSaving(true)
    const inlineNewStops = buildInlineStopDrafts(orderedStops)
    const basePayload = {
      expectedServiceRevision: isEditMode ? expectedServiceRev : null,
      expectedRouteRevision: isEditMode ? expectedRouteRev : null,
      createNewOperator: isEditMode ? false : autoOperator.createNew,
      newOperator:
        !isEditMode && autoOperator.createNew
          ? {
              operatorId: autoOperator.operatorId,
              operatorName: autoOperator.operatorName,
              serviceType: autoOperator.serviceType,
            }
          : null,
      existingOperatorId: isEditMode
        ? String(svc.operator_id ?? autoOperator.operatorId)
        : autoOperator.createNew
          ? ''
          : autoOperator.operatorId,
      createNewRoute: !isEditMode,
      copySharedRoute: false,
      existingRouteId: isEditMode && routeIdParam ? routeIdParam : '',
      routeDraft: {
        routeId: isEditMode && routeIdParam ? routeIdParam : autoIdentity.routeId,
        publicRouteNumber: effectivePublicCode,
        direction,
        serviceCategory,
        originStopId: orderedStops[0].stopId,
        destinationStopId: orderedStops[orderedStops.length - 1].stopId,
        viaSummary: effectiveViaSummary,
        verificationStatus,
      },
      inlineNewStops,
      replaceRouteStops: true,
      routeStops: orderedStops.map((s, idx) => ({
        stopSequence: idx + 1,
        stopId: s.stopId,
        pickupAllowed: s.pickupAllowed,
        dropoffAllowed: s.dropoffAllowed,
      })),
      publishedBusName: publishedBusName.trim(),
      coachType: coachType.trim() || 'AC Seater',
      isAc,
      seatType,
      calendarId: calendarId.trim() || 'CAL_DAILY',
      firstDeparture: firstDeparture.trim() || '05:30',
      lastDeparture: lastDeparture.trim() || '21:30',
      frequencyMinMinutes: Math.max(1, Number(frequencyMin) || 60),
      typicalDurationMinutes: Math.max(10, Number(effectiveDuration) || 120),
      minFareInr: Math.max(0, Number(minFareInr) || 0),
      sourceId: sourceId.trim() || 'ADMIN_CONSOLE',
      verificationStatus,
      customFields,
    }

    try {
      const committed: ComposeServiceResult[] = []
      const primaryRes =
        isEditMode && routeIdParam
          ? await adminApi.composeUpdateService(routeIdParam, expectedServiceRev, basePayload)
          : await adminApi.composeCreateService(basePayload)
      committed.push(primaryRes)

      // Optional automated return (DOWN) direction using already-created stops & operator
      if (!isEditMode && createReturnTrip && direction !== 'DOWN') {
        const reversed = [...orderedStops].reverse()
        // If inline stops were created in primary call, resolve their newly generated names from DB on return? Wait: primary allocated new STP_ IDs, so only create return cleanly if all stops already existed or skip new aliases safely.
        const allPreExisting = orderedStops.every((s) => s.matched)
        if (allPreExisting) {
          const returnPayload = {
            ...basePayload,
            createNewOperator: false,
            newOperator: null,
            existingOperatorId: primaryRes.operatorId,
            inlineNewStops: [],
            routeDraft: {
              ...basePayload.routeDraft,
              routeId: `${autoIdentity.routeId}_DOWN`,
              direction: 'DOWN',
              originStopId: reversed[0].stopId,
              destinationStopId: reversed[reversed.length - 1].stopId,
              viaSummary: reversed.slice(1, -1).map((s) => s.stopName).join(' - '),
            },
            routeStops: reversed.map((s, idx) => ({
              stopSequence: idx + 1,
              stopId: s.stopId,
              pickupAllowed: s.pickupAllowed,
              dropoffAllowed: s.dropoffAllowed,
            })),
          }
          const revRes = await adminApi.composeCreateService(returnPayload)
          committed.push(revRes)
        }
      }

      setSaveResults(committed)
      setDirty(false)
      setExpectedServiceRev(primaryRes.serviceRevision)
      setExpectedRouteRev(primaryRes.routeRevision)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-services'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-overview'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-ref-routes'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-ref-operators'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-ref-stops-all'] }),
      ])

      if (addAnotherAfter) {
        resetForNextBus()
      }
    } catch (err) {
      if (err instanceof AdminApiError) {
        if (err.status === 409 && err.payload?.currentRevision !== undefined) {
          setConflictState({
            open: true,
            message: err.message,
            currentRevision: err.payload.currentRevision,
            currentState: err.payload.currentState,
          })
        } else {
          setErrorMsg(err.message)
          if (err.payload?.fieldErrors) {
            setFieldErrors(err.payload.fieldErrors)
          }
        }
      } else {
        setErrorMsg('Failed to save bus service.')
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <AdminShell
      breadcrumb={isEditMode ? `Edit Bus · ${routeIdParam}` : 'Smart Add Bus'}
      primaryAction={
        <Link
          to="/admin/services"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#E5E1D8] text-xs font-bold text-[#0B2341] hover:bg-[#F5F3EF]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          All Services
        </Link>
      }
    >
      <div className="max-w-5xl space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-[#A04100]">
              <Wand2 className="w-3.5 h-3.5 text-[#FC7728]" />
              Smart Automated Entry
            </span>
            <h1 className="text-2xl font-extrabold text-[#000D21] tracking-tight mt-0.5">
              {isEditMode
                ? `Edit ${publishedBusName || routeIdParam}`
                : duplicateFromId
                  ? `Duplicate Bus Service`
                  : 'Add Bus in Seconds'}
            </h1>
            <p className="text-xs sm:text-sm text-[#44474E] mt-1">
              Enter your bus name, stops (comma, arrow, or space-separated), fare, and schedule — operator &amp; route IDs are assigned automatically.
            </p>
          </div>

          {!isEditMode && (
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex rounded-xl bg-[#F5F3EF] p-1 border border-[#E5E1D8]"
                role="tablist"
                aria-label="Bus creation mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={entryMode === 'single'}
                  onClick={() => setEntryMode('single')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                    entryMode === 'single'
                      ? 'bg-[#0B2341] text-white shadow-2xs'
                      : 'text-[#44474E] hover:text-[#0B2341]'
                  }`}
                >
                  <BusFront className="w-3.5 h-3.5 text-[#FC7728]" />
                  Single Bus
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={entryMode === 'csv'}
                  onClick={() => setEntryMode('csv')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                    entryMode === 'csv'
                      ? 'bg-[#0B2341] text-white shadow-2xs'
                      : 'text-[#44474E] hover:text-[#0B2341]'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#FC7728]" />
                  Bulk CSV Upload
                </button>
              </div>
              {entryMode === 'single' && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      applyQuickTemplate({
                        busName: 'WBTC AC Express',
                        stops: 'Esplanade, Kolaghat, Contai, Digha',
                        minFare: 160,
                        stdFare: 220,
                        first: '05:30',
                        last: '20:30',
                        freq: 45,
                      })
                    }
                    className="px-2.5 py-1.5 rounded-xl bg-white border border-[#E5E1D8] text-[11px] font-bold text-[#0B2341] hover:border-[#FC7728] cursor-pointer"
                  >
                    Sample: WBTC Digha
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      applyQuickTemplate({
                        busName: 'Shyamoli Volvo AC Sleeper',
                        stops: 'Esplanade, Barasat, Malda, Raiganj, Siliguri',
                        minFare: 950,
                        stdFare: 1300,
                        first: '20:00',
                        last: '22:30',
                        freq: 60,
                      })
                    }
                    className="px-2.5 py-1.5 rounded-xl bg-white border border-[#E5E1D8] text-[11px] font-bold text-[#0B2341] hover:border-[#FC7728] cursor-pointer"
                  >
                    Sample: Private Siliguri
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {!isEditMode && entryMode === 'csv' ? (
          <CsvBulkBusImporter catalogOperators={catalogOperators} catalogStops={catalogStops} />
        ) : (
          <>

        {/* Success Feedback */}
        <AnimatePresence>
          {saveResults.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: ADMIN_EASE }}
              className="rounded-2xl bg-[#E3F6EC] border border-[#00522C]/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <div className="text-sm font-extrabold text-[#00522C] flex items-center gap-2">
                  <Check className="w-4 h-4" />
                  Saved {saveResults.length} bus service{saveResults.length > 1 ? 's' : ''} cleanly to PostgreSQL!
                </div>
                <p className="text-xs text-[#00522C]/90 mt-0.5">
                  Auto-assigned ID:{' '}
                  <span className="font-mono font-bold">
                    {saveResults.map((r) => r.routeId).join(', ')}
                  </span>{' '}
                  · Operator <span className="font-mono font-bold">{saveResults[0].operatorId}</span> ·{' '}
                  {saveResults[0].stopCount} stops
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/admin/routes/${encodeURIComponent(saveResults[0].routeId)}`)
                  }
                  className="px-3.5 py-2 rounded-xl bg-[#00522C] text-white text-xs font-bold cursor-pointer"
                >
                  View route
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/admin/services')}
                  className="px-3.5 py-2 rounded-xl bg-white border border-[#00522C]/30 text-xs font-bold text-[#00522C] cursor-pointer"
                >
                  All services
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Error Alert */}
        {errorMsg && (
          <div
            role="alert"
            className="rounded-2xl bg-[#FFDAD6] border border-[#BA1A1A]/40 p-4 text-xs font-semibold text-[#93000A]"
          >
            {errorMsg}
            {Object.keys(fieldErrors).length > 0 && (
              <ul className="mt-2 list-disc list-inside space-y-0.5">
                {Object.entries(fieldErrors).map(([k, v]) => (
                  <li key={k}>
                    <span className="font-mono">{k}</span>: {v}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* 1. Bus Name & Operator Ownership */}
        <section className="rounded-3xl bg-white border border-[#E5E1D8] p-5 sm:p-6 shadow-[0_4px_20px_-10px_rgba(11,35,65,0.08)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-[#0B2341] text-white inline-flex items-center justify-center">
                <BusFront className="w-4 h-4 text-[#FC7728]" />
              </span>
              <div>
                <h2 className="text-sm font-extrabold text-[#000D21]">1. Bus Name &amp; Auto-Assigned Identity</h2>
                <p className="text-[11px] text-[#526174]">
                  Operator prefix (<span className="font-mono">GOV_</span> / <span className="font-mono">PVT_</span>) &amp; route code assign automatically.
                </p>
              </div>
            </div>

            {/* Government vs Private Selector */}
            <div className="inline-flex rounded-xl bg-[#F5F3EF] p-1 border border-[#E5E1D8]">
              {(['Private', 'Government'] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => {
                    setOwnership(tier)
                    setOwnershipManual(true)
                    setManualOperatorId('')
                    setDirty(true)
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    ownership === tier
                      ? 'bg-[#0B2341] text-white shadow-2xs'
                      : 'text-[#44474E] hover:text-[#0B2341]'
                  }`}
                >
                  {tier}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-7 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="smart-bus-name" className="block text-xs font-bold text-[#000D21]">
                  Bus Name
                </label>
                {checkingSingleDuplicate && (
                  <span className="text-[11px] font-semibold text-[#526174]">
                    Checking existing PostgreSQL buses…
                  </span>
                )}
              </div>
              <input
                id="smart-bus-name"
                type="text"
                autoFocus
                value={publishedBusName}
                onChange={(e) => handleBusNameChange(e.target.value)}
                placeholder="e.g. WBTC AC Express, Shyamoli Volvo Sleeper, or Private 3C/1"
                className="w-full h-11 rounded-xl border border-[#C4C6CE] bg-[#FCFBF9] px-3.5 text-sm font-semibold text-[#000D21] focus:bg-white focus:border-[#0B2341] focus:ring-4 focus:ring-[#0B2341]/8 focus:outline-none transition-all"
              />
              {!isEditMode && singleDuplicateMatch?.matched && singleDuplicateMatch.existingRouteId && (
                <div
                  role="alert"
                  className="mt-2 rounded-2xl border border-[#FC7728]/55 bg-[#FFF7F0] p-3 text-xs text-[#142338] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-[#A04100] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="font-extrabold text-[#A04100]">
                        {singleDuplicateMatch.matchType === 'EXACT_NAME_DIRECTION'
                          ? 'Duplicate bus already exists in PostgreSQL'
                          : singleDuplicateMatch.matchType === 'SAME_BUS_NAME'
                            ? 'Same bus name exists in another direction'
                            : 'Same route number already exists in PostgreSQL'}
                      </div>
                      <div className="text-[11px] text-[#44474E] mt-0.5">
                        <strong>{singleDuplicateMatch.existingBusName}</strong> ({singleDuplicateMatch.existingDirection}) ·{' '}
                        <span className="font-mono">{singleDuplicateMatch.existingRouteId}</span> · ₹
                        {singleDuplicateMatch.existingMinFareInr ?? '—'} ·{' '}
                        {singleDuplicateMatch.existingStopNames.length} stops
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        `/admin/services/${encodeURIComponent(singleDuplicateMatch.existingRouteId!)}/edit`,
                      )
                    }
                    className="px-3 py-1.5 rounded-xl bg-[#0B2341] text-white text-[11px] font-bold hover:bg-[#000D21] shrink-0 cursor-pointer"
                  >
                    Open &amp; Edit Existing
                  </button>
                </div>
              )}
            </div>

            {/* Live Auto-Assigned Chips */}
            <div className="lg:col-span-5 rounded-2xl bg-[#FBF9F5] border border-[#EAE8E4] p-3.5 space-y-1.5">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#A04100] flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-[#FC7728]" />
                Auto-Assigned IDs
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2 py-0.5 rounded-md bg-white border border-[#E5E1D8] font-mono font-bold text-[#0B2341]">
                  {autoOperator.operatorId}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-[#EFF3F7] font-mono font-bold text-[#0B2341]">
                  {effectivePublicCode}
                </span>
                <span className="text-[11px] font-semibold text-[#44474E]">
                  {autoOperator.createNew ? 'New Operator Auto-Created' : autoOperator.operatorName}
                </span>
              </div>
            </div>
          </div>

          {/* 1-Click Coach Presets & Route Direction */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-[#526174] mr-1">Coach Preset:</span>
              {COACH_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setCoachPresetId(preset.id)
                    setCoachType(preset.coachType)
                    setIsAc(preset.isAc)
                    setSeatType(preset.seatType)
                    setServiceCategory(preset.serviceCategory)
                    setDirty(true)
                  }}
                  className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                    coachPresetId === preset.id
                      ? 'bg-[#FFF7F0] border-[#FC7728] text-[#A04100]'
                      : 'bg-white border-[#EAE8E4] text-[#44474E] hover:border-[#0B2341]/30'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-[#526174]">Route Direction:</span>
              <div
                role="group"
                aria-label="Route Direction"
                className="inline-flex rounded-xl bg-[#F5F3EF] p-0.5 border border-[#E5E1D8]"
              >
                {[
                  { id: 'UP', label: 'UP →' },
                  { id: 'DOWN', label: '← DOWN' },
                  { id: 'CIRCULAR', label: 'Both Ways (Circular)' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setDirection(opt.id)
                      if (opt.id === 'CIRCULAR') setCreateReturnTrip(false)
                      setDirty(true)
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      direction === opt.id
                        ? opt.id === 'CIRCULAR'
                          ? 'bg-[#0B2341] text-white shadow-2xs'
                          : 'bg-white text-[#0B2341] shadow-2xs border border-[#E5E1D8]'
                        : 'text-[#44474E] hover:text-[#0B2341]'
                    }`}
                  >
                    {opt.id === 'CIRCULAR' && (
                      <ArrowLeftRight className="w-3.5 h-3.5 text-[#FC7728]" />
                    )}
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {direction === 'CIRCULAR' && (
            <div className="rounded-2xl bg-[#EFF3F7] border border-[#0B2341]/15 px-3.5 py-2 text-xs font-semibold text-[#0B2341] flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-[#FC7728] shrink-0" />
              <span>
                <strong>Bidirectional (Single Route):</strong> Passengers searching either{' '}
                <span className="font-bold">Origin → Destination</span> or{' '}
                <span className="font-bold">Destination → Origin</span> will find this bus cleanly without creating duplicate UP/DOWN routes.
              </span>
            </div>
          )}
        </section>

        {/* 2. Stops Input (Comma / Arrow / Space Separated + Instant DB Match) */}
        <section className="rounded-3xl bg-white border border-[#E5E1D8] p-5 sm:p-6 shadow-[0_4px_20px_-10px_rgba(11,35,65,0.08)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-[#E3F6EC] text-[#00522C] inline-flex items-center justify-center">
                <MapPin className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-sm font-extrabold text-[#000D21]">2. Route Stops (Comma, Arrow, or Space Separated)</h2>
                <p className="text-[11px] text-[#526174]">
                  First stop becomes Origin; last stop becomes Destination. Matches 360+ catalog stops or creates new ones inline.
                </p>
              </div>
            </div>
            <span className="text-xs font-extrabold text-[#0B2341] bg-[#EFF3F7] px-3 py-1 rounded-full">
              {orderedStops.length} stops queued
            </span>
          </div>

          <div>
            <label htmlFor="smart-stops-input" className="sr-only">
              Stops separated by commas or spaces
            </label>
            <textarea
              id="smart-stops-input"
              rows={2}
              value={stopsRawText}
              onChange={(e) => handleApplySmartStopsText(e.target.value)}
              placeholder="Type stops separated by commas or spaces — e.g. Esplanade, Kolaghat, Nandakumar, Contai, Digha"
              className="w-full rounded-2xl border border-[#C4C6CE] bg-[#FCFBF9] px-3.5 py-2.5 text-sm font-medium text-[#000D21] focus:bg-white focus:border-[#0B2341] focus:ring-4 focus:ring-[#0B2341]/8 focus:outline-none transition-all resize-none"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Sequenced Stops Live Match List */}
            <div className="lg:col-span-8 space-y-2">
              {orderedStops.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#D4D6DE] bg-[#FBF9F5] p-6 text-center text-xs text-[#526174]">
                  Start typing stops above (e.g. <span className="font-semibold text-[#0B2341]">Esplanade, Burdwan, Asansol</span>) or click any stop on the right.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {orderedStops.map((row, idx) => (
                    <motion.div
                      key={row.localKey}
                      layout
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.16, ease: ADMIN_EASE }}
                      className={`rounded-2xl border p-3.5 transition-colors ${
                        row.matched
                          ? 'bg-[#FBF9F5] border-[#EAE8E4]'
                          : 'bg-[#FFF7F0] border-[#FC7728]/40'
                      }`}
                    >
                      <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <span className="w-6 h-6 rounded-full bg-[#0B2341] text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0 mt-0.5">
                            {idx + 1}
                          </span>
                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-extrabold text-[#000D21]">{row.stopName}</span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  row.matched
                                    ? 'bg-[#E3F6EC] text-[#00522C]'
                                    : 'bg-[#FFDBCB] text-[#A04100]'
                                }`}
                              >
                                {row.matched
                                  ? `DB Match · ${row.locality ? `${row.locality}, ` : ''}${row.district}`
                                  : 'New Stop (Creates in DB)'}
                              </span>
                              {idx === 0 && (
                                <span className="text-[10px] font-bold text-[#0B2341] bg-white border border-[#E5E1D8] px-1.5 py-0.5 rounded">
                                  Origin
                                </span>
                              )}
                              {idx === orderedStops.length - 1 && idx > 0 && (
                                <span className="text-[10px] font-bold text-[#A04100] bg-white border border-[#FFDBCB] px-1.5 py-0.5 rounded">
                                  Destination
                                </span>
                              )}
                            </div>

                            {/* Searchable Database Stop Selector + Create New Switcher */}
                            <div className="flex flex-wrap items-center gap-2">
                              <StopDbCombobox
                                matched={row.matched}
                                selectedStopId={row.stopId}
                                selectedStopName={row.stopName}
                                rawQuery={row.rawQuery}
                                catalogStops={catalogStops}
                                onSelectCatalogStop={(st) => selectStopAlternative(idx, st)}
                                onSelectCreateNew={() => switchRowToCreateNew(idx)}
                              />

                              {!row.matched && (
                                <div className="inline-flex items-center gap-1.5">
                                  <span className="text-[10px] font-semibold text-[#A04100]">District (auto-coords):</span>
                                  <select
                                    value={row.district}
                                    onChange={(e) => updateUnmatchedDistrict(idx, e.target.value)}
                                    className="rounded-xl border border-[#D4D6DE] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#000D21]"
                                  >
                                    {Object.keys(WB_DISTRICT_CENTROIDS).map((d) => (
                                      <option key={d} value={d}>
                                        {d}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}
                            </div>

                            {!row.matched && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                                <input
                                  type="text"
                                  value={row.stopName}
                                  onChange={(e) =>
                                    updateUnmatchedStopField(idx, { stopName: e.target.value })
                                  }
                                  placeholder="New stop name (e.g. Karunamoyee More)"
                                  className="rounded-xl border border-[#D4D6DE] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#000D21] focus:border-[#0B2341] focus:outline-none"
                                />
                                <input
                                  type="text"
                                  value={row.locality}
                                  onChange={(e) =>
                                    updateUnmatchedStopField(idx, { locality: e.target.value })
                                  }
                                  placeholder="Locality / nearby road (e.g. Motilal Gupta Rd)"
                                  className="rounded-xl border border-[#D4D6DE] bg-white px-2.5 py-1.5 text-[11px] text-[#000D21] focus:border-[#0B2341] focus:outline-none"
                                />
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 text-[11px]">
                          <label className="inline-flex items-center gap-1 font-semibold text-[#44474E]">
                            <input
                              type="checkbox"
                              checked={row.pickupAllowed}
                              onChange={(e) =>
                                setOrderedStops((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, pickupAllowed: e.target.checked } : r,
                                  ),
                                )
                              }
                            />
                            Board
                          </label>
                          <label className="inline-flex items-center gap-1 font-semibold text-[#44474E]">
                            <input
                              type="checkbox"
                              checked={row.dropoffAllowed}
                              onChange={(e) =>
                                setOrderedStops((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, dropoffAllowed: e.target.checked } : r,
                                  ),
                                )
                              }
                            />
                            Drop
                          </label>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveStop(idx, -1)}
                            className="p-1 rounded-lg border border-[#D4D6DE] bg-white disabled:opacity-35 cursor-pointer"
                            aria-label="Move up"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === orderedStops.length - 1}
                            onClick={() => moveStop(idx, 1)}
                            className="p-1 rounded-lg border border-[#D4D6DE] bg-white disabled:opacity-35 cursor-pointer"
                            aria-label="Move down"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeStop(idx)}
                            className="p-1 rounded-lg text-[#BA1A1A] hover:bg-[#FFDAD6] cursor-pointer"
                            aria-label="Remove stop"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </div>
              )}
            </div>

            {/* Quick Append DB Stop Search */}
            <div className="lg:col-span-4 rounded-2xl border border-[#EAE8E4] bg-[#FBF9F5]/75 p-3 space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#526174] absolute left-3 top-2.5" />
                <input
                  type="search"
                  value={stopPickerSearch}
                  onChange={(e) => setStopPickerSearch(e.target.value)}
                  placeholder="Quick add existing stop…"
                  className="w-full rounded-xl border border-[#D4D6DE] bg-white pl-8 pr-3 py-1.5 text-xs focus:border-[#0B2341] focus:outline-none"
                />
              </div>
              <div className="max-h-[260px] overflow-y-auto admin-table-scroll divide-y divide-[#EAE8E4] bg-white rounded-xl border border-[#EAE8E4]">
                {filteredQuickStops.map((st) => (
                  <button
                    key={st.stopId}
                    type="button"
                    onClick={() => handleAppendCatalogStop(st)}
                    className="w-full px-3 py-2 text-left hover:bg-[#FFF7F0] flex items-center justify-between gap-2 text-xs cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[#000D21] truncate">{st.stopName}</div>
                      <div className="text-[10px] text-[#526174] truncate">{st.district}</div>
                    </div>
                    <Plus className="w-3.5 h-3.5 text-[#A04100] shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 3. Fare & Schedule */}
        <section className="rounded-3xl bg-white border border-[#E5E1D8] p-5 sm:p-6 shadow-[0_4px_20px_-10px_rgba(11,35,65,0.08)] space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Fare Inputs */}
            <div className="lg:col-span-5 space-y-3">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[#FFF0E5] text-[#A04100] inline-flex items-center justify-center">
                  <IndianRupee className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-sm font-extrabold text-[#000D21]">3. Fare &amp; Minimum Fare</h2>
                  <p className="text-[11px] text-[#526174]">Minimum fare is stored directly in PostgreSQL.</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="min-fare-inr" className="block text-xs font-bold text-[#000D21] mb-1">
                    Minimum Fare (₹)
                  </label>
                  <input
                    id="min-fare-inr"
                    type="number"
                    min={0}
                    value={minFareInr}
                    onChange={(e) => {
                      const val = Number(e.target.value)
                      setMinFareInr(val)
                      setDirty(true)
                    }}
                    className="w-full h-11 rounded-xl border border-[#C4C6CE] bg-[#FCFBF9] px-3 text-sm font-bold text-[#000D21] focus:bg-white focus:border-[#0B2341] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="standard-fare-inr" className="block text-xs font-bold text-[#000D21] mb-1">
                    End-to-End Fare (₹)
                  </label>
                  <input
                    id="standard-fare-inr"
                    type="number"
                    min={0}
                    value={standardFareInr}
                    onChange={(e) => setStandardFareInr(Number(e.target.value))}
                    className="w-full h-11 rounded-xl border border-[#C4C6CE] bg-[#FCFBF9] px-3 text-sm font-bold text-[#000D21] focus:bg-white focus:border-[#0B2341] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Schedule Inputs */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[#EEF5FD] text-[#0B2341] inline-flex items-center justify-center">
                  <Clock className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-sm font-extrabold text-[#000D21]">4. Departure Times &amp; Frequency</h2>
                  <p className="text-[11px] text-[#526174]">Everything else (duration, daily calendar, status) is pre-configured.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="first-dep" className="block text-xs font-bold text-[#000D21] mb-1">
                    First Departure
                  </label>
                  <input
                    id="first-dep"
                    type="time"
                    value={firstDeparture}
                    onChange={(e) => {
                      setFirstDeparture(e.target.value)
                      setDirty(true)
                    }}
                    className="w-full h-11 rounded-xl border border-[#C4C6CE] bg-[#FCFBF9] px-3 text-sm font-mono font-semibold text-[#000D21] focus:bg-white focus:border-[#0B2341] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="last-dep" className="block text-xs font-bold text-[#000D21] mb-1">
                    Last Departure
                  </label>
                  <input
                    id="last-dep"
                    type="time"
                    value={lastDeparture}
                    onChange={(e) => {
                      setLastDeparture(e.target.value)
                      setDirty(true)
                    }}
                    className="w-full h-11 rounded-xl border border-[#C4C6CE] bg-[#FCFBF9] px-3 text-sm font-mono font-semibold text-[#000D21] focus:bg-white focus:border-[#0B2341] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="freq-mins" className="block text-xs font-bold text-[#000D21] mb-1">
                    Frequency (mins)
                  </label>
                  <input
                    id="freq-mins"
                    type="number"
                    min={5}
                    value={frequencyMin}
                    onChange={(e) => {
                      setFrequencyMin(Number(e.target.value))
                      setDirty(true)
                    }}
                    className="w-full h-11 rounded-xl border border-[#C4C6CE] bg-[#FCFBF9] px-3 text-sm font-semibold text-[#000D21] focus:bg-white focus:border-[#0B2341] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-[#526174]">Quick interval:</span>
                  {[15, 30, 45, 60, 120].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setFrequencyMin(m)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                        frequencyMin === m
                          ? 'bg-[#0B2341] text-white border-[#0B2341]'
                          : 'bg-white text-[#44474E] border-[#EAE8E4]'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>

                {!isEditMode && direction !== 'CIRCULAR' && (
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-[#0B2341] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createReturnTrip}
                      onChange={(e) => setCreateReturnTrip(e.target.checked)}
                    />
                    <Repeat className="w-3.5 h-3.5 text-[#FC7728]" />
                    Also create reverse (DOWN) trip
                  </label>
                )}
                {direction === 'CIRCULAR' && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#EFF3F7] text-[11px] font-bold text-[#0B2341]">
                    <ArrowLeftRight className="w-3.5 h-3.5 text-[#FC7728]" />
                    Bidirectional · Single route serves both ways
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Collapsible Auto-Assigned IDs & Advanced Settings */}
          <div className="border-t border-[#EAE8E4] pt-4">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-2 text-xs font-extrabold text-[#526174] hover:text-[#0B2341] cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#A04100]" />
              {showAdvanced ? 'Hide' : 'Show'} Auto-Assigned IDs, Coach &amp; Custom Fields
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${showAdvanced ? 'rotate-180' : ''}`}
              />
            </button>

            <AnimatePresence>
              {showAdvanced && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="pt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div>
                      <label className="block font-bold text-[#000D21] mb-1">Override Operator</label>
                      <select
                        disabled={isEditMode}
                        value={manualOperatorId}
                        onChange={(e) => setManualOperatorId(e.target.value)}
                        className="w-full rounded-xl border border-[#C4C6CE] bg-white px-3 py-2 text-xs"
                      >
                        <option value="">Auto ({autoOperator.operatorId})</option>
                        {catalogOperators.map((op) => (
                          <option key={op.operatorId} value={op.operatorId}>
                            {op.operatorName} ({op.operatorId})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-[#000D21] mb-1">Public Bus Code</label>
                      <input
                        value={manualPublicCode}
                        onChange={(e) => setManualPublicCode(e.target.value)}
                        placeholder={`Auto (${autoIdentity.publicRouteNumber})`}
                        className="w-full rounded-xl border border-[#C4C6CE] bg-white px-3 py-2 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#000D21] mb-1">Direction</label>
                      <select
                        value={direction}
                        onChange={(e) => setDirection(e.target.value)}
                        className="w-full rounded-xl border border-[#C4C6CE] bg-white px-3 py-2 text-xs"
                      >
                        <option value="UP">UP (Outbound)</option>
                        <option value="DOWN">DOWN (Return)</option>
                        <option value="CIRCULAR">CIRCULAR (Bidirectional ↔ Both Ways)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-[#000D21] mb-1">Estimated Duration (mins)</label>
                      <input
                        type="number"
                        min={10}
                        value={effectiveDuration}
                        onChange={(e) => setDurationOverride(Number(e.target.value))}
                        className="w-full rounded-xl border border-[#C4C6CE] bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#000D21] mb-1">Coach Type Label</label>
                      <input
                        value={coachType}
                        onChange={(e) => setCoachType(e.target.value)}
                        className="w-full rounded-xl border border-[#C4C6CE] bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#000D21] mb-1">Service Category</label>
                      <input
                        value={serviceCategory}
                        onChange={(e) => setServiceCategory(e.target.value)}
                        className="w-full rounded-xl border border-[#C4C6CE] bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#000D21] mb-1">Calendar ID</label>
                      <input
                        value={calendarId}
                        onChange={(e) => setCalendarId(e.target.value)}
                        className="w-full rounded-xl border border-[#C4C6CE] bg-white px-3 py-2 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#000D21] mb-1">Verification &amp; Source</label>
                      <div className="flex gap-2">
                        <select
                          value={verificationStatus}
                          onChange={(e) => setVerificationStatus(e.target.value)}
                          className="flex-1 rounded-xl border border-[#C4C6CE] bg-white px-2 py-2 text-xs"
                        >
                          <option value="VERIFIED">VERIFIED</option>
                          <option value="PARTIAL">PARTIAL</option>
                          <option value="DIRECTORY_ONLY">DIRECTORY_ONLY</option>
                        </select>
                        <input
                          value={sourceId}
                          onChange={(e) => setSourceId(e.target.value)}
                          className="w-28 rounded-xl border border-[#C4C6CE] bg-white px-2 py-2 text-xs font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="mt-4">
                    <CustomFieldsSection
                      resourceType="bus_services"
                      values={customFields}
                      onChange={(next) => {
                        setCustomFields(next)
                        setDirty(true)
                      }}
                      fieldErrors={fieldErrors}
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Action Footer */}
          <div className="pt-4 border-t border-[#EAE8E4] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-[#44474E] space-y-0.5">
              <div>
                Ready:{' '}
                <span className="font-bold text-[#000D21]">
                  {publishedBusName || 'Enter Bus Name'}
                </span>{' '}
                ·{' '}
                <span className="font-semibold text-[#0B2341]">
                  {orderedStops.length >= 2
                    ? `${orderedStops[0].stopName} → ${orderedStops[orderedStops.length - 1].stopName}`
                    : 'Add at least 2 stops'}
                </span>
              </div>
              <div className="text-[11px] text-[#526174]">
                Min ₹{minFareInr} (Std ₹{standardFareInr}) · {firstDeparture}–{lastDeparture} · Every {frequencyMin}m · {effectiveDuration}m est.
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!isEditMode && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void submitBus(true)}
                  className="px-4 py-2.5 rounded-xl border border-[#0B2341]/30 bg-white text-xs font-bold text-[#0B2341] hover:bg-[#EFF3F7] disabled:opacity-50 cursor-pointer"
                >
                  Save &amp; Add Next
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => void submitBus(false)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0B2341] to-[#133258] text-white text-xs font-bold hover:shadow-[0_10px_22px_-6px_rgba(252,119,40,0.35)] disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-4 h-4 text-[#FC7728]" />
                {saving
                  ? 'Saving to PostgreSQL…'
                  : isEditMode
                    ? 'Save Changes'
                    : 'Save & Publish Bus'}
              </button>
            </div>
          </div>
        </section>
          </>
        )}
      </div>

      <ConflictResolveModal
        open={conflictState.open}
        message={conflictState.message}
        currentRevision={conflictState.currentRevision}
        currentState={conflictState.currentState}
        onClose={() => setConflictState({ open: false, message: '' })}
        onReloadServer={() => {
          setConflictState({ open: false, message: '' })
          void refetchPreloaded()
        }}
      />
    </AdminShell>
  )
}
