import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { adminApi, AdminApiError } from '../api/adminApi'
import type { CsvRowEditablePatch } from '../components/CsvStagedBusCard'
import {
  AdminCsvImportContext,
  type CsvImportSummary,
  type CsvToastNotice,
  type DuplicateCheckStatus,
} from './adminCsvImportHook'
import {
  applyDuplicateMatchesToRows,
  buildCsvImportRows,
  recomputeCsvRowsState,
  reparseRowStopsWithCatalog,
  type CsvBusImportRow,
  type CsvHeaderMap,
  type CsvRowAction,
} from '../utils/csvBusParser'
import {
  WB_DISTRICT_CENTROIDS,
  buildInlineStopDrafts,
  deriveAutoRouteIdentity,
  inferOperatorFromBusName,
  toSlug,
  type CatalogOperatorOption,
  type CatalogStopOption,
} from '../utils/smartBusAutoAssign'

const STORAGE_KEY = 'onego_admin_csv_staging_v1'

interface PersistedCsvStaging {
  filename: string | null
  headerMap: CsvHeaderMap | null
  rows: CsvBusImportRow[]
  duplicateCheckStatus: DuplicateCheckStatus
}

function loadPersistedState(): PersistedCsvStaging {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return { filename: null, headerMap: null, rows: [], duplicateCheckStatus: 'idle' }
    }
    const parsed = JSON.parse(raw) as Partial<PersistedCsvStaging>
    const rows = Array.isArray(parsed.rows)
      ? parsed.rows.map((r) =>
          r.importStatus === 'saving'
            ? { ...r, importStatus: 'pending' as const, importMessage: undefined }
            : r,
        )
      : []
    return {
      filename: typeof parsed.filename === 'string' ? parsed.filename : null,
      headerMap: parsed.headerMap ?? null,
      rows: recomputeCsvRowsState(rows),
      duplicateCheckStatus: parsed.duplicateCheckStatus ?? 'idle',
    }
  } catch {
    return { filename: null, headerMap: null, rows: [], duplicateCheckStatus: 'idle' }
  }
}

export function AdminCsvImportProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [filename, setFilename] = useState<string | null>(() => loadPersistedState().filename)
  const [headerMap, setHeaderMap] = useState<CsvHeaderMap | null>(() => loadPersistedState().headerMap)
  const [rows, setRows] = useState<CsvBusImportRow[]>(() => loadPersistedState().rows)
  const [duplicateCheckStatus, setDuplicateCheckStatus] = useState<DuplicateCheckStatus>(
    () => loadPersistedState().duplicateCheckStatus,
  )
  const [duplicateCheckError, setDuplicateCheckError] = useState<string | null>(null)
  const [viewAllOpen, setViewAllOpen] = useState(false)
  const [importing, setImporting] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [autoClearSecondsLeft, setAutoClearSecondsLeft] = useState<number | null>(null)
  const [completionToast, setCompletionToast] = useState<CsvToastNotice | null>(null)

  const rowsRef = useRef<CsvBusImportRow[]>(rows)
  const recheckTimerRef = useRef<number | null>(null)
  const storageTimerRef = useRef<number | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const scanRequestIdRef = useRef(0)

  const showEphemeralToast = useCallback((toast: Omit<CsvToastNotice, 'id'>, durationMs = 4200) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current)
    }
    setCompletionToast({ ...toast, id: Date.now() })
    if (durationMs > 0) {
      toastTimerRef.current = window.setTimeout(() => {
        setCompletionToast((curr) => (curr?.variant === toast.variant ? null : curr))
      }, durationMs)
    }
  }, [])

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current)
    }
    setCompletionToast(null)
  }, [])

  const cancelAutoClear = useCallback(() => {
    setAutoClearSecondsLeft(null)
    setCompletionToast((curr) => (curr?.variant === 'countdown' ? null : curr))
  }, [])

  const commitRows = useCallback(
    (updater: CsvBusImportRow[] | ((prev: CsvBusImportRow[]) => CsvBusImportRow[])) => {
      const next = typeof updater === 'function' ? updater(rowsRef.current) : updater
      rowsRef.current = next
      setRows(next)
      return next
    },
    [],
  )

  // Mirror lightweight staged state into sessionStorage (debounced) so back-button preserves progress even for 150+ row CSVs
  useEffect(() => {
    if (storageTimerRef.current) {
      window.clearTimeout(storageTimerRef.current)
    }
    storageTimerRef.current = window.setTimeout(() => {
      try {
        if (rows.length === 0 && !filename) {
          window.sessionStorage.removeItem(STORAGE_KEY)
        } else {
          const compactRows = rows.map((r) => ({
            ...r,
            stops: r.stops.map((s) => ({ ...s, alternatives: [] })),
          }))
          const payload: PersistedCsvStaging = {
            filename,
            headerMap,
            rows: compactRows,
            duplicateCheckStatus,
          }
          window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
        }
      } catch {
        // ignore storage quota errors gracefully
      }
    }, 250)
    return () => {
      if (storageTimerRef.current) {
        window.clearTimeout(storageTimerRef.current)
      }
    }
  }, [filename, headerMap, rows, duplicateCheckStatus])

  useEffect(() => {
    return () => {
      if (recheckTimerRef.current) {
        window.clearTimeout(recheckTimerRef.current)
      }
    }
  }, [])

  const runDuplicateScan = useCallback(async (explicitRows?: CsvBusImportRow[]) => {
    const targetRows = explicitRows ?? rowsRef.current
    if (targetRows.length === 0) return

    const requestId = ++scanRequestIdRef.current
    setDuplicateCheckStatus('checking')
    setDuplicateCheckError(null)
    try {
      const matches = await adminApi.checkBulkBusDuplicates(
        targetRows.map((r) => ({
          rowIndex: r.rowIndex,
          busName: r.publishedBusName,
          direction: r.direction,
          publicRouteNumber: r.publicRouteNumber,
        })),
      )
      if (scanRequestIdRef.current !== requestId) return
      commitRows((prev) => applyDuplicateMatchesToRows(prev, matches))
      setDuplicateCheckStatus('verified')
    } catch (err) {
      if (scanRequestIdRef.current !== requestId) return
      setDuplicateCheckStatus('error')
      setDuplicateCheckError(
        err instanceof Error ? err.message : 'Unable to check existing PostgreSQL buses right now.',
      )
    }
  }, [commitRows])

  const scheduleDuplicateRescan = useCallback(() => {
    if (recheckTimerRef.current) {
      window.clearTimeout(recheckTimerRef.current)
    }
    recheckTimerRef.current = window.setTimeout(() => {
      void runDuplicateScan()
    }, 320)
  }, [runDuplicateScan])

  const loadCsvContent = useCallback(
    (
      name: string,
      text: string,
      catalogOperators: CatalogOperatorOption[],
      catalogStops: CatalogStopOption[],
    ) => {
      const parsed = buildCsvImportRows(text, catalogOperators, catalogStops)
      setAutoClearSecondsLeft(null)
      dismissToast()
      setFilename(name)
      setHeaderMap(parsed.headerMap)
      commitRows(parsed.rows)
      setProgress({ done: 0, total: 0 })
      setDuplicateCheckError(null)
      if (parsed.rows.length > 0) {
        setDuplicateCheckStatus('checking')
        void runDuplicateScan(parsed.rows)
      } else {
        setDuplicateCheckStatus('idle')
      }
    },
    [commitRows, dismissToast, runDuplicateScan],
  )

  const clearCsv = useCallback(
    (announce = false) => {
      if (importing) return
      if (recheckTimerRef.current) {
        window.clearTimeout(recheckTimerRef.current)
        recheckTimerRef.current = null
      }
      if (storageTimerRef.current) {
        window.clearTimeout(storageTimerRef.current)
        storageTimerRef.current = null
      }
      setAutoClearSecondsLeft(null)
      setFilename(null)
      setHeaderMap(null)
      commitRows([])
      setDuplicateCheckStatus('idle')
      setDuplicateCheckError(null)
      setProgress({ done: 0, total: 0 })
      setViewAllOpen(false)
      try {
        window.sessionStorage.removeItem(STORAGE_KEY)
      } catch {
        // ignore
      }
      if (announce) {
        showEphemeralToast(
          {
            title: 'Workspace cleared & temporary memory freed',
            subtitle: 'All uploaded buses are safely in PostgreSQL. Ready for your next CSV.',
            variant: 'cleared',
          },
          4500,
        )
      } else {
        dismissToast()
      }
    },
    [commitRows, dismissToast, importing, showEphemeralToast],
  )

  // Countdown tick -> auto-clears staged CSV data & frees temporary sessionStorage/memory at 0s
  useEffect(() => {
    if (autoClearSecondsLeft === null) return
    if (autoClearSecondsLeft <= 0) {
      const t = window.setTimeout(() => {
        clearCsv(true)
      }, 150)
      return () => window.clearTimeout(t)
    }
    const timer = window.setTimeout(() => {
      setAutoClearSecondsLeft((prev) => (prev === null ? null : Math.max(0, prev - 1)))
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [autoClearSecondsLeft, clearCsv])

  useEffect(() => {
    return () => {
      if (recheckTimerRef.current) window.clearTimeout(recheckTimerRef.current)
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  const changeRowAction = useCallback(
    (rowIndex: number, action: CsvRowAction) => {
      commitRows((prev) =>
        recomputeCsvRowsState(
          prev.map((r) => {
            if (r.rowIndex !== rowIndex) return r
            return {
              ...r,
              action,
              expanded: action === 'skip' ? false : r.expanded,
              importStatus:
                r.importStatus === 'skipped' && action !== 'skip'
                  ? 'pending'
                  : r.importStatus,
              importMessage:
                r.importStatus === 'skipped' && action !== 'skip'
                  ? undefined
                  : r.importMessage,
            }
          }),
        ),
      )
    },
    [commitRows],
  )

  const toggleRowExpand = useCallback(
    (rowIndex: number) => {
      commitRows((prev) =>
        prev.map((r) => (r.rowIndex === rowIndex ? { ...r, expanded: !r.expanded } : r)),
      )
    },
    [commitRows],
  )

  const updateRowFields = useCallback(
    (
      rowIndex: number,
      patch: CsvRowEditablePatch,
      catalogOperators: CatalogOperatorOption[],
    ) => {
      const identityChanged =
        patch.publishedBusName !== undefined ||
        patch.ownership !== undefined ||
        patch.direction !== undefined ||
        patch.publicRouteNumber !== undefined

      commitRows((prev) => {
        const next = prev.map((r) => {
          if (r.rowIndex !== rowIndex) return r
          const updated: CsvBusImportRow = { ...r, ...patch }

          if (patch.ownership !== undefined || patch.publishedBusName !== undefined) {
            const op = inferOperatorFromBusName(
              updated.publishedBusName,
              updated.ownership,
              catalogOperators,
            )
            updated.operatorCreateNew = op.createNew
            updated.operatorId = op.operatorId
            updated.operatorName = op.operatorName
            updated.operatorServiceType = op.serviceType
          }

          if (
            patch.publishedBusName !== undefined ||
            patch.ownership !== undefined ||
            patch.direction !== undefined
          ) {
            const autoIdentity = deriveAutoRouteIdentity({
              busName: updated.publishedBusName,
              ownership: updated.ownership,
              operatorId: updated.operatorId,
              originName: updated.stops[0]?.stopName,
              destinationName: updated.stops[updated.stops.length - 1]?.stopName,
              direction: updated.direction,
            })
            updated.routeId = autoIdentity.routeId
            if (patch.publicRouteNumber === undefined && patch.publishedBusName !== undefined) {
              updated.publicRouteNumber = autoIdentity.publicRouteNumber
            }
          }

          return updated
        })

        return recomputeCsvRowsState(next)
      })

      if (identityChanged) {
        scheduleDuplicateRescan()
      }
    },
    [commitRows, scheduleDuplicateRescan],
  )

  const changeRowStopsText = useCallback(
    (rowIndex: number, rawText: string, catalogStops: CatalogStopOption[]) => {
      commitRows((prev) =>
        recomputeCsvRowsState(
          prev.map((r) =>
            r.rowIndex === rowIndex ? reparseRowStopsWithCatalog(r, rawText, catalogStops) : r,
          ),
        ),
      )
    },
    [commitRows],
  )

  const selectRowCatalogStop = useCallback(
    (rowIndex: number, stopIdx: number, stop: CatalogStopOption) => {
      commitRows((prev) =>
        recomputeCsvRowsState(
          prev.map((r) =>
            r.rowIndex === rowIndex
              ? {
                  ...r,
                  stops: r.stops.map((s, idx) =>
                    idx === stopIdx
                      ? {
                          ...s,
                          matched: true,
                          manualOverride: true,
                          stopId: stop.stopId,
                          stopName: stop.stopName,
                          locality: stop.locality,
                          district: stop.district,
                          latitude: WB_DISTRICT_CENTROIDS[stop.district]?.lat ?? s.latitude,
                          longitude: WB_DISTRICT_CENTROIDS[stop.district]?.lng ?? s.longitude,
                        }
                      : s,
                  ),
                }
              : r,
          ),
        ),
      )
    },
    [commitRows],
  )

  const selectRowCreateNewStop = useCallback(
    (rowIndex: number, stopIdx: number) => {
      commitRows((prev) =>
        recomputeCsvRowsState(
          prev.map((r) =>
            r.rowIndex === rowIndex
              ? {
                  ...r,
                  stops: r.stops.map((s, idx) => {
                    if (idx !== stopIdx) return s
                    const name = s.rawQuery || s.stopName
                    return {
                      ...s,
                      matched: false,
                      manualOverride: true,
                      stopId: `NEW_STP_${toSlug(name, 'STOP', 20)}`,
                      stopName: name,
                      locality: name,
                      district: 'Kolkata',
                      latitude: WB_DISTRICT_CENTROIDS.Kolkata.lat,
                      longitude: WB_DISTRICT_CENTROIDS.Kolkata.lng,
                    }
                  }),
                }
              : r,
          ),
        ),
      )
    },
    [commitRows],
  )

  const bulkResolveDbMatches = useCallback(
    (mode: 'replace' | 'skip') => {
      commitRows((prev) =>
        recomputeCsvRowsState(
          prev.map((r) => {
            if (r.importStatus === 'saved') return r
            if (mode === 'skip') {
              if (r.dbMatch?.matched || r.inCsvDuplicateOfRow) {
                return { ...r, action: 'skip', expanded: false }
              }
              return r
            }
            if (r.dbMatch?.matched && r.dbMatch.existingRouteId && !r.inCsvDuplicateOfRow) {
              return {
                ...r,
                action: 'replace',
                importStatus: r.importStatus === 'skipped' ? 'pending' : r.importStatus,
                importMessage: r.importStatus === 'skipped' ? undefined : r.importMessage,
              }
            }
            return r
          }),
        ),
      )
    },
    [commitRows],
  )

  const runBatchImport = useCallback(
    async (onlyFailed = false) => {
      if (importing) return

      const snapshot = rowsRef.current
      if (!onlyFailed) {
        commitRows((prev) =>
          prev.map((r) =>
            r.action === 'skip' && r.importStatus === 'pending'
              ? { ...r, importStatus: 'skipped', importMessage: 'Skipped by admin' }
              : r,
          ),
        )
      }

      const queue = snapshot.filter(
        (r) =>
          r.action !== 'skip' &&
          r.validationErrors.length === 0 &&
          (onlyFailed ? r.importStatus === 'error' : r.importStatus !== 'saved'),
      )
      if (queue.length === 0) return

      setImporting(true)
      setProgress({ done: 0, total: queue.length })

      const createdOperatorMap = new Map<string, string>()
      const createdStopMap = new Map<string, CatalogStopOption>()

      let completed = 0
      for (const row of queue) {
        commitRows((prev) =>
          prev.map((r) =>
            r.rowIndex === row.rowIndex
              ? { ...r, importStatus: 'saving', importMessage: undefined }
              : r,
          ),
        )

        try {
          const reconciledStops = row.stops.map((s) => {
            if (s.matched) return s
            const cached = createdStopMap.get(s.stopName.trim().toLowerCase())
            if (!cached) return s
            return {
              ...s,
              matched: true,
              stopId: cached.stopId,
              stopName: cached.stopName,
              locality: cached.locality,
              district: cached.district,
            }
          })

          const inlineNewStops = buildInlineStopDrafts(reconciledStops)
          const cachedOpId = createdOperatorMap.get(row.operatorName.trim().toLowerCase())
          const createNewOperator = !cachedOpId && row.operatorCreateNew
          const isReplace = row.action === 'replace' && Boolean(row.dbMatch?.existingRouteId)
          const targetRouteId = isReplace ? row.dbMatch!.existingRouteId! : row.routeId

          const payload = {
            expectedServiceRevision: isReplace ? row.dbMatch?.existingServiceRevision : null,
            expectedRouteRevision: isReplace ? row.dbMatch?.existingRouteRevision : null,
            createNewOperator,
            newOperator: createNewOperator
              ? {
                  operatorId: row.operatorId,
                  operatorName: row.operatorName,
                  serviceType: row.operatorServiceType,
                }
              : null,
            existingOperatorId: cachedOpId ?? (createNewOperator ? '' : row.operatorId),
            createNewRoute: !isReplace,
            copySharedRoute: false,
            existingRouteId: isReplace ? targetRouteId : '',
            routeDraft: {
              routeId: targetRouteId,
              publicRouteNumber: row.publicRouteNumber,
              direction: row.direction,
              serviceCategory: row.serviceCategory,
              originStopId: reconciledStops[0].stopId,
              destinationStopId: reconciledStops[reconciledStops.length - 1].stopId,
              viaSummary:
                reconciledStops.length > 2
                  ? reconciledStops
                      .slice(1, -1)
                      .map((s) => s.stopName)
                      .join(' - ')
                  : reconciledStops.map((s) => s.stopName).join(' - '),
              verificationStatus: 'VERIFIED',
            },
            inlineNewStops,
            replaceRouteStops: true,
            routeStops: reconciledStops.map((s, idx) => ({
              stopSequence: idx + 1,
              stopId: s.stopId,
              pickupAllowed: s.pickupAllowed,
              dropoffAllowed: s.dropoffAllowed,
            })),
            publishedBusName: row.publishedBusName.trim(),
            coachType: row.coachType,
            isAc: row.isAc,
            seatType: row.seatType,
            calendarId: 'CAL_DAILY',
            firstDeparture: row.firstDeparture,
            lastDeparture: row.lastDeparture,
            frequencyMinMinutes: row.frequencyMinMinutes,
            typicalDurationMinutes: row.typicalDurationMinutes,
            minFareInr: row.minFareInr,
            sourceId: 'CSV_BULK_IMPORT',
            verificationStatus: 'VERIFIED',
            customFields: {},
          }

          const res = isReplace
            ? await adminApi.composeUpdateService(
                targetRouteId,
                row.dbMatch?.existingServiceRevision,
                payload,
              )
            : await adminApi.composeCreateService(payload)

          if (createNewOperator) {
            createdOperatorMap.set(row.operatorName.trim().toLowerCase(), res.operatorId)
          }

          if (inlineNewStops.length > 0) {
            const detail = await adminApi.getRecord('bus_routes', res.routeId)
            for (const st of detail.relationships?.stops ?? []) {
              const nameKey = String(st.stop_name ?? '').trim().toLowerCase()
              if (nameKey && !createdStopMap.has(nameKey)) {
                createdStopMap.set(nameKey, {
                  stopId: String(st.stop_id),
                  stopName: String(st.stop_name),
                  locality: st.locality ? String(st.locality) : '',
                  district: st.district ? String(st.district) : 'Kolkata',
                })
              }
            }
          }

          commitRows((prev) =>
            prev.map((r) =>
              r.rowIndex === row.rowIndex
                ? {
                    ...r,
                    importStatus: 'saved',
                    committedRouteId: res.routeId,
                    importMessage: isReplace
                      ? `Replaced (${res.stopCount} stops)`
                      : `Added (${res.stopCount} stops)`,
                  }
                : r,
            ),
          )
        } catch (err) {
          const msg =
            err instanceof AdminApiError
              ? err.message
              : err instanceof Error
                ? err.message
                : 'Import failed'
          commitRows((prev) =>
            prev.map((r) =>
              r.rowIndex === row.rowIndex
                ? { ...r, importStatus: 'error', importMessage: msg }
                : r,
            ),
          )
        } finally {
          completed += 1
          setProgress({ done: completed, total: queue.length })
        }
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-services'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-overview'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-ref-routes'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-ref-operators'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-ref-stops-all'] }),
      ])
      setImporting(false)

      const finalRows = rowsRef.current
      const finalSaved = finalRows.filter((r) => r.importStatus === 'saved').length
      const finalFailed = finalRows.filter((r) => r.importStatus === 'error').length
      const finalSkipped = finalRows.filter((r) => r.action === 'skip').length
      const remainingScheduled = finalRows.filter(
        (r) => r.action !== 'skip' && r.validationErrors.length === 0 && r.importStatus !== 'saved',
      ).length

      if (finalSaved > 0 && finalFailed === 0 && remainingScheduled === 0) {
        setAutoClearSecondsLeft(10)
        showEphemeralToast(
          {
            title: `All ${finalSaved} bus${finalSaved === 1 ? '' : 'es'} added to PostgreSQL!`,
            subtitle: `${finalSkipped > 0 ? `${finalSkipped} duplicates skipped · ` : ''}Auto-clearing workspace in 10s.`,
            variant: 'countdown',
          },
          0,
        )
      }
    },
    [commitRows, importing, queryClient, showEphemeralToast],
  )

  const summary = useMemo<CsvImportSummary>(() => {
    let addReady = 0
    let replaceReady = 0
    let skipCount = 0
    let savedCount = 0
    let failedCount = 0
    let validationBlocked = 0
    let dbMatchedCount = 0
    let exactConflictCount = 0
    let inCsvDuplicateCount = 0

    for (const r of rows) {
      if (r.dbMatch?.matched) dbMatchedCount += 1
      if (r.dbMatch?.matched && r.dbMatch.matchType === 'EXACT_NAME_DIRECTION') {
        exactConflictCount += 1
      }
      if (r.inCsvDuplicateOfRow) inCsvDuplicateCount += 1
      if (r.importStatus === 'saved') savedCount += 1
      if (r.importStatus === 'error') failedCount += 1

      if (r.action === 'skip') {
        skipCount += 1
      } else if (r.validationErrors.length > 0) {
        validationBlocked += 1
      } else if (r.importStatus !== 'saved') {
        if (r.action === 'replace') replaceReady += 1
        else addReady += 1
      }
    }

    return {
      addReady,
      replaceReady,
      readyTotal: addReady + replaceReady,
      skipCount,
      savedCount,
      failedCount,
      validationBlocked,
      dbMatchedCount,
      exactConflictCount,
      inCsvDuplicateCount,
      totalConflicts: dbMatchedCount + inCsvDuplicateCount,
    }
  }, [rows])

  return (
    <AdminCsvImportContext.Provider
      value={{
        filename,
        headerMap,
        rows,
        duplicateCheckStatus,
        duplicateCheckError,
        importing,
        progress,
        autoClearSecondsLeft,
        completionToast,
        viewAllOpen,
        setViewAllOpen,
        summary,
        loadCsvContent,
        clearCsv,
        cancelAutoClear,
        dismissToast,
        runDuplicateScan,
        changeRowAction,
        toggleRowExpand,
        updateRowFields,
        changeRowStopsText,
        selectRowCatalogStop,
        selectRowCreateNewStop,
        bulkResolveDbMatches,
        runBatchImport,
      }}
    >
      {children}
    </AdminCsvImportContext.Provider>
  )
}
