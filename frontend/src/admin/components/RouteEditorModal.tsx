import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  Check,
  Copy,
  ExternalLink,
  GripVertical,
  Loader2,
  Plus,
  Save,
  Search,
  Trash2,
  Waypoints,
  X,
} from 'lucide-react'
import { adminApi, AdminApiError } from '../api/adminApi'
import type { ResourceRecordResponse, RouteStopInput } from '../types/admin'
import { copyToClipboard } from '../utils/copyToClipboard'
import { getFocusableElements } from '../utils/modalFocus'
import { CustomFieldsSection } from './CustomFieldsSection'
import { RouteCorridorText, RouteDirectionBadge } from './RouteDirectionBadge'
import {
  ADMIN_DRAWER_SPRING,
  ADMIN_EASE,
  ADMIN_EXIT_EASE,
  ADMIN_SPRING,
  ADMIN_STANDARD_EASE,
  ADMIN_TAP_SCALE,
} from './adminMotionConfig'

const routeDetailsSchema = z.object({
  publicRouteNumber: z
    .string()
    .trim()
    .min(1, 'Public route number is required.')
    .max(60, 'Route number cannot exceed 60 characters.'),
  direction: z.enum(['UP', 'DOWN', 'CIRCULAR']),
  verificationStatus: z.enum(['VERIFIED', 'PARTIAL', 'DIRECTORY_ONLY', 'UNVERIFIED']),
  serviceCategory: z.string().trim().min(1, 'Service category is required.').max(80),
  originStopId: z.string().trim().min(1, 'Source endpoint is required.'),
  destinationStopId: z.string().trim().min(1, 'Destination endpoint is required.'),
  viaSummary: z.string().trim().max(500),
  sourceId: z.string().trim().max(120),
})

type RouteDetailsValues = z.infer<typeof routeDetailsSchema>

export interface RouteConflictInfo {
  message: string
  rev?: number
  state?: Record<string, unknown>
}

interface TimelineRow extends RouteStopInput {
  instanceId: string
  stopName: string
  district: string
}

interface RouteEditorModalProps {
  open: boolean
  routeId: string | null
  initialTab?: 'details' | 'stops'
  rowSummary?: {
    originName?: string
    destinationName?: string
  } | null
  reloadNonce?: number
  onClose: () => void
  onSwitchRoute: (nextRouteId: string) => void
  onSaved: (message: string) => void
  onConflict: (conflict: RouteConflictInfo) => void
}

let timelineInstanceSeq = 1
function nextInstanceId(): string {
  timelineInstanceSeq += 1
  return `rt-stop-${timelineInstanceSeq}`
}

function normalizeDirection(raw: unknown): 'UP' | 'DOWN' | 'CIRCULAR' {
  const up = String(raw ?? 'UP').trim().toUpperCase()
  if (up === 'DOWN' || up === 'CIRCULAR') return up
  return 'UP'
}

function normalizeVerification(
  raw: unknown,
): 'VERIFIED' | 'PARTIAL' | 'DIRECTORY_ONLY' | 'UNVERIFIED' {
  const up = String(raw ?? 'VERIFIED').trim().toUpperCase()
  if (up === 'PARTIAL' || up === 'DIRECTORY_ONLY' || up === 'UNVERIFIED') return up
  return 'VERIFIED'
}

function buildInitialTimeline(record: ResourceRecordResponse | undefined): TimelineRow[] {
  return (record?.relationships?.stops ?? []).map((rs, idx) => ({
    instanceId: nextInstanceId(),
    stopSequence: Number(rs.stop_sequence ?? idx + 1),
    stopId: String(rs.stop_id ?? ''),
    stopName: String(rs.stop_name ?? rs.stop_id ?? ''),
    district: rs.district ? String(rs.district) : '',
    pickupAllowed: Boolean(rs.pickup_allowed ?? true),
    dropoffAllowed: Boolean(rs.dropoff_allowed ?? true),
  }))
}

const VERIFICATION_LABELS: Record<string, string> = {
  VERIFIED: 'Verified',
  PARTIAL: 'Partial',
  DIRECTORY_ONLY: 'Directory only',
  UNVERIFIED: 'Unverified',
}

export function RouteEditorModal({
  open,
  routeId,
  initialTab = 'details',
  rowSummary = null,
  reloadNonce = 0,
  onClose,
  onSwitchRoute,
  onSaved,
  onConflict,
}: RouteEditorModalProps) {
  const queryClient = useQueryClient()
  const prefersReduced = useReducedMotion()
  const modalRef = useRef<HTMLDivElement | null>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)

  const [activeTab, setActiveTab] = useState<'details' | 'stops'>(initialTab)
  const [copiedId, setCopiedId] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [pendingSwitchRouteId, setPendingSwitchRouteId] = useState<string | null>(null)

  const [customFields, setCustomFields] = useState<Record<string, unknown>>({})
  const [customDirty, setCustomDirty] = useState(false)
  const [timeline, setTimeline] = useState<TimelineRow[]>([])
  const [stopsDirty, setStopsDirty] = useState(false)
  const [dragIdx, setDragIdx] = useState<number | null>(null)

  const [endpointStopFilter, setEndpointStopFilter] = useState('')
  const [stopQuery, setStopQuery] = useState('')
  const [savingMeta, setSavingMeta] = useState(false)
  const [savingStops, setSavingStops] = useState(false)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const {
    data: detail,
    isLoading: loadingDetail,
    isError: detailError,
    error: detailErrObj,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: ['admin-route-detail', routeId, reloadNonce],
    queryFn: () => adminApi.getRecord('bus_routes', routeId!),
    enabled: open && Boolean(routeId),
  })

  const { data: endpointStopsData } = useQuery({
    queryKey: ['admin-route-endpoint-stops', endpointStopFilter],
    queryFn: () => adminApi.listResource('bus_stops', { q: endpointStopFilter, size: 50 }),
    enabled: open,
  })

  const { data: appendStopsData, isLoading: loadingAppendStops } = useQuery({
    queryKey: ['admin-route-stop-search', stopQuery],
    queryFn: () => adminApi.listResource('bus_stops', { q: stopQuery, size: 30 }),
    enabled: open && activeTab === 'stops',
  })

  const syncedValues = useMemo<RouteDetailsValues>(() => {
    const d = detail?.data ?? {}
    return {
      publicRouteNumber: String(d.public_route_number ?? ''),
      direction: normalizeDirection(d.direction),
      verificationStatus: normalizeVerification(d.verification_status),
      serviceCategory: String(d.service_category ?? ''),
      originStopId: String(d.origin_stop_id ?? ''),
      destinationStopId: String(d.destination_stop_id ?? ''),
      viaSummary: String(d.via_summary ?? ''),
      sourceId: String(d.source_id ?? ''),
    }
  }, [detail])

  // Track open session & fetched revision cleanly without useEffect setState
  const openSessionKey = open && routeId ? `${routeId}:${initialTab}` : ''
  const [prevOpenSessionKey, setPrevOpenSessionKey] = useState(openSessionKey)
  if (openSessionKey !== prevOpenSessionKey) {
    setPrevOpenSessionKey(openSessionKey)
    if (open) {
      setActiveTab(initialTab)
      setConfirmDiscard(false)
      setPendingSwitchRouteId(null)
      setFeedback(null)
      setFieldErrors({})
      setEndpointStopFilter('')
      setStopQuery('')
      setDragIdx(null)
    }
  }

  const loadedKey =
    open && routeId && detail ? `${routeId}:v${detail.revision}:${reloadNonce}` : ''
  const [prevLoadedKey, setPrevLoadedKey] = useState(loadedKey)
  if (loadedKey !== prevLoadedKey) {
    setPrevLoadedKey(loadedKey)
    if (detail) {
      setCustomFields(detail.customValues ?? {})
      setCustomDirty(false)
      setTimeline(buildInitialTimeline(detail))
      setStopsDirty(false)
    }
  }

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isDirty },
  } = useForm<RouteDetailsValues>({
    resolver: zodResolver(routeDetailsSchema),
    values: syncedValues,
  })

  // eslint-disable-next-line react-hooks/incompatible-library
  const watchedNumber = watch('publicRouteNumber')
  const watchedDir = watch('direction')
  const watchedStatus = watch('verificationStatus')
  const watchedOriginId = watch('originStopId')
  const watchedDestId = watch('destinationStopId')

  const detailsDirty = isDirty || customDirty
  const hasUnsavedChanges = detailsDirty || stopsDirty

  const attemptClose = useCallback(() => {
    if (savingMeta || savingStops) return
    if (hasUnsavedChanges && !confirmDiscard) {
      setPendingSwitchRouteId(null)
      setConfirmDiscard(true)
      return
    }
    setConfirmDiscard(false)
    setPendingSwitchRouteId(null)
    onClose()
  }, [savingMeta, savingStops, hasUnsavedChanges, confirmDiscard, onClose])

  const attemptSwitchSibling = useCallback(
    (nextId: string) => {
      if (savingMeta || savingStops) return
      if (hasUnsavedChanges && !confirmDiscard) {
        setPendingSwitchRouteId(nextId)
        setConfirmDiscard(true)
        return
      }
      setConfirmDiscard(false)
      setPendingSwitchRouteId(null)
      onSwitchRoute(nextId)
    },
    [savingMeta, savingStops, hasUnsavedChanges, confirmDiscard, onSwitchRoute],
  )

  // Capture opener focus on open & restore on close
  useEffect(() => {
    if (!open) return
    previousFocusRef.current = document.activeElement as HTMLElement | null
    const focusTimer = window.setTimeout(() => {
      const focusables = getFocusableElements(modalRef.current)
      focusables[0]?.focus()
    }, 50)

    return () => {
      window.clearTimeout(focusTimer)
      previousFocusRef.current?.focus?.()
    }
  }, [open])

  // Keyboard focus trap + Escape-to-close
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        attemptClose()
        return
      }
      if (e.key === 'Tab' && modalRef.current) {
        const focusables = getFocusableElements(modalRef.current)
        if (focusables.length === 0) return
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, attemptClose])

  const stopLabelMap = useMemo(() => {
    const map = new Map<string, string>()
    if (detail?.data.origin_stop_id && rowSummary?.originName) {
      map.set(String(detail.data.origin_stop_id), rowSummary.originName)
    }
    if (detail?.data.destination_stop_id && rowSummary?.destinationName) {
      map.set(String(detail.data.destination_stop_id), rowSummary.destinationName)
    }
    for (const st of detail?.relationships?.stops ?? []) {
      map.set(String(st.stop_id ?? ''), String(st.stop_name ?? st.stop_id ?? ''))
    }
    for (const st of timeline) {
      if (st.stopId) map.set(st.stopId, st.stopName)
    }
    for (const st of endpointStopsData?.items ?? []) {
      map.set(String(st.stop_id ?? ''), String(st.stop_name ?? st.stop_id ?? ''))
    }
    return map
  }, [
    detail?.data.origin_stop_id,
    detail?.data.destination_stop_id,
    detail?.relationships?.stops,
    rowSummary?.originName,
    rowSummary?.destinationName,
    timeline,
    endpointStopsData?.items,
  ])

  const missingOriginLookup = Boolean(
    open && watchedOriginId && !stopLabelMap.has(watchedOriginId),
  )
  const missingDestLookup = Boolean(
    open && watchedDestId && !stopLabelMap.has(watchedDestId),
  )

  const { data: originStopRecord } = useQuery({
    queryKey: ['admin-stop-label', watchedOriginId],
    queryFn: () => adminApi.getRecord('bus_stops', watchedOriginId),
    enabled: missingOriginLookup,
    staleTime: 60_000,
  })

  const { data: destStopRecord } = useQuery({
    queryKey: ['admin-stop-label', watchedDestId],
    queryFn: () => adminApi.getRecord('bus_stops', watchedDestId),
    enabled: missingDestLookup,
    staleTime: 60_000,
  })

  const resolvedOriginName =
    stopLabelMap.get(watchedOriginId) ??
    (originStopRecord?.data.stop_name ? String(originStopRecord.data.stop_name) : watchedOriginId)
  const resolvedDestName =
    stopLabelMap.get(watchedDestId) ??
    (destStopRecord?.data.stop_name ? String(destStopRecord.data.stop_name) : watchedDestId)

  const endpointOptions = useMemo(() => {
    const seen = new Set<string>()
    const list: Array<{ stopId: string; label: string }> = []
    const pushOpt = (id: string, name: string, district?: string) => {
      if (!id || seen.has(id)) return
      seen.add(id)
      list.push({
        stopId: id,
        label: district ? `${name} (${district}) · ${id}` : `${name} · ${id}`,
      })
    }
    if (watchedOriginId) {
      pushOpt(watchedOriginId, resolvedOriginName)
    }
    if (watchedDestId) {
      pushOpt(watchedDestId, resolvedDestName)
    }
    for (const st of timeline) {
      pushOpt(st.stopId, st.stopName, st.district)
    }
    for (const st of endpointStopsData?.items ?? []) {
      pushOpt(
        String(st.stop_id ?? ''),
        String(st.stop_name ?? st.stop_id ?? ''),
        st.district ? String(st.district) : undefined,
      )
    }
    return list
  }, [
    watchedOriginId,
    watchedDestId,
    resolvedOriginName,
    resolvedDestName,
    timeline,
    endpointStopsData?.items,
  ])

  const syncEndpointsFromTimeline = (nextRows: TimelineRow[]) => {
    if (nextRows.length === 0) return
    setValue('originStopId', nextRows[0].stopId, { shouldDirty: true })
    setValue('destinationStopId', nextRows[nextRows.length - 1].stopId, { shouldDirty: true })
  }

  const renumberRows = (rows: TimelineRow[]) =>
    rows.map((r, i) => ({ ...r, stopSequence: i + 1 }))

  const moveTimelineRow = (idx: number, delta: -1 | 1) => {
    const targetIdx = idx + delta
    if (targetIdx < 0 || targetIdx >= timeline.length) return
    const copy = [...timeline]
    const [moved] = copy.splice(idx, 1)
    copy.splice(targetIdx, 0, moved)
    const next = renumberRows(copy)
    setTimeline(next)
    setStopsDirty(true)
    syncEndpointsFromTimeline(next)
  }

  const removeTimelineRow = (instanceId: string) => {
    const next = renumberRows(timeline.filter((r) => r.instanceId !== instanceId))
    setTimeline(next)
    setStopsDirty(true)
    syncEndpointsFromTimeline(next)
  }

  const reverseTimeline = () => {
    if (timeline.length < 2) return
    const next = renumberRows([...timeline].reverse())
    setTimeline(next)
    setStopsDirty(true)
    syncEndpointsFromTimeline(next)
  }

  const handleCopyId = async () => {
    if (!routeId) return
    if (await copyToClipboard(routeId)) {
      setCopiedId(true)
      window.setTimeout(() => setCopiedId(false), 1400)
    }
  }

  const handleSaveDetails = async (values: RouteDetailsValues) => {
    if (!routeId || !detail) return
    setSavingMeta(true)
    setFeedback(null)
    setFieldErrors({})
    try {
      await adminApi.updateRecord('bus_routes', routeId, detail.revision, {
        public_route_number: values.publicRouteNumber.trim(),
        direction: values.direction,
        service_category: values.serviceCategory.trim(),
        origin_stop_id: values.originStopId,
        destination_stop_id: values.destinationStopId,
        via_summary: values.viaSummary.trim(),
        source_id: values.sourceId.trim(),
        verification_status: values.verificationStatus,
        customFields,
      })
      setCustomDirty(false)
      setFeedback({ type: 'ok', text: `Route details for ${values.publicRouteNumber} saved.` })
      await refetchDetail()
      await queryClient.invalidateQueries({ queryKey: ['admin-routes'] })
      await queryClient.invalidateQueries({ queryKey: ['admin-overview'] })
      onSaved(`Route ${values.publicRouteNumber} details updated`)
    } catch (error) {
      if (error instanceof AdminApiError) {
        if (error.status === 409) {
          onConflict({
            message: error.message,
            rev: error.payload?.currentRevision,
            state: error.payload?.currentState,
          })
          return
        }
        if (error.payload?.fieldErrors) {
          setFieldErrors(error.payload.fieldErrors)
        }
        setFeedback({ type: 'err', text: error.message })
      } else {
        setFeedback({
          type: 'err',
          text: error instanceof Error ? error.message : 'Failed to save route details.',
        })
      }
    } finally {
      setSavingMeta(false)
    }
  }

  const handleSaveStopSequence = async () => {
    if (!routeId || !detail || timeline.length === 0) return
    setSavingStops(true)
    setFeedback(null)
    try {
      await adminApi.replaceRouteStops(
        routeId,
        detail.revision,
        timeline.map((t, idx) => ({
          stopSequence: idx + 1,
          stopId: t.stopId,
          pickupAllowed: t.pickupAllowed,
          dropoffAllowed: t.dropoffAllowed,
        })),
      )

      const newOrigin = timeline[0].stopId
      const newDest = timeline[timeline.length - 1].stopId
      const origChanged =
        newOrigin !== String(detail.data.origin_stop_id ?? '') ||
        newDest !== String(detail.data.destination_stop_id ?? '')

      const refreshed = await refetchDetail()
      const freshRecord = refreshed.data

      if (origChanged && freshRecord) {
        const fd = freshRecord.data
        await adminApi.updateRecord('bus_routes', routeId, freshRecord.revision, {
          public_route_number: String(fd.public_route_number ?? ''),
          direction: String(fd.direction ?? 'UP'),
          service_category: String(fd.service_category ?? ''),
          origin_stop_id: newOrigin,
          destination_stop_id: newDest,
          via_summary: String(fd.via_summary ?? ''),
          source_id: String(fd.source_id ?? ''),
          verification_status: String(fd.verification_status ?? 'VERIFIED'),
        })
        await refetchDetail()
      }

      setStopsDirty(false)
      setFeedback({
        type: 'ok',
        text: `Saved ${timeline.length} ordered stops & synced route endpoints.`,
      })
      await queryClient.invalidateQueries({ queryKey: ['admin-routes'] })
      await queryClient.invalidateQueries({ queryKey: ['admin-overview'] })
      onSaved(`Saved ${timeline.length} ordered stops on ${watchedNumber || routeId}`)
    } catch (error) {
      if (error instanceof AdminApiError) {
        if (error.status === 409) {
          onConflict({
            message: error.message,
            rev: error.payload?.currentRevision,
            state: error.payload?.currentState,
          })
          return
        }
        setFeedback({ type: 'err', text: error.message })
      } else {
        setFeedback({
          type: 'err',
          text: error instanceof Error ? error.message : 'Failed to save stop sequence.',
        })
      }
    } finally {
      setSavingStops(false)
    }
  }

  if (typeof document === 'undefined') return null

  const linkedServices = detail?.relationships?.services ?? []
  const siblingDirections = detail?.relationships?.oppositeDirections ?? []
  const animateTimelineLayout = !prefersReduced && timeline.length <= 60

  return createPortal(
    <AnimatePresence>
      {open && routeId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center md:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-route-title"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: ADMIN_EASE }}
            onClick={() => attemptClose()}
            className="fixed inset-0 bg-[#0B2341]/45 backdrop-blur-[4px]"
            aria-hidden="true"
          />

          {/* Centered Modal */}
          <motion.div
            ref={modalRef}
            initial={prefersReduced ? false : { opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReduced
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.98, transition: { duration: 0.18, ease: ADMIN_EXIT_EASE } }
            }
            transition={prefersReduced ? { duration: 0 } : ADMIN_DRAWER_SPRING}
            className="relative z-10 w-full h-full md:h-auto md:w-[70vw] md:max-w-[1150px] md:max-h-[88vh] bg-white md:rounded-[18px] border border-[#E5E2DC] shadow-[0_24px_64px_rgba(0,13,33,0.22)] flex flex-col overflow-hidden"
          >
            {/* Sticky Modal Header */}
            <header className="px-5 sm:px-6 pt-4 pb-0 border-b border-[#E5E2DC] bg-white shrink-0">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#F5F3EF] border border-[#E5E2DC] text-[#0B2341] flex items-center justify-center shrink-0">
                    <Waypoints className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2
                        id="edit-route-title"
                        className="text-[18px] font-bold text-[#000D21] leading-tight"
                      >
                        Edit Route
                      </h2>
                      {Boolean(watchedNumber || detail?.data.public_route_number) && (
                        <>
                          <span className="text-[#44474E]/50">·</span>
                          <span className="text-[16px] font-bold text-[#0B2341] tabular-nums">
                            {watchedNumber || String(detail?.data.public_route_number ?? '')}
                          </span>
                        </>
                      )}
                      <RouteDirectionBadge direction={watchedDir} />
                      {detail && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-medium bg-[#F5F3EF] text-[#44474E] border border-[#E5E2DC]">
                          v{detail.revision}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <code className="font-mono text-[12px] text-[#44474E] bg-[#F5F3EF] px-2 py-0.5 rounded border border-[#E5E2DC]">
                        {routeId}
                      </code>
                      <button
                        type="button"
                        onClick={() => void handleCopyId()}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[12px] font-medium text-[#0B2341] hover:bg-[#F5F3EF] transition-colors cursor-pointer"
                      >
                        {copiedId ? (
                          <span className="inline-flex items-center gap-1 text-[#00522C] font-semibold">
                            <Check className="w-3.5 h-3.5" /> Copied
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <Copy className="w-3.5 h-3.5" /> Copy
                          </span>
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    to={
                      linkedServices.length > 0
                        ? `/admin/services/${encodeURIComponent(routeId)}/edit`
                        : '/admin/services/new'
                    }
                    className="h-8 px-3 rounded-lg border border-[#E5E2DC] bg-white text-[12px] font-medium text-[#000D21] hover:bg-[#FBF9F5] inline-flex items-center gap-1.5 transition-colors"
                  >
                    <span>
                      {linkedServices.length > 0
                        ? 'Open linked Bus Service Editor'
                        : 'Attach Bus Service'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#44474E]" />
                  </Link>

                  <motion.button
                    type="button"
                    whileTap={{ scale: ADMIN_TAP_SCALE }}
                    onClick={() => attemptClose()}
                    disabled={savingMeta || savingStops}
                    aria-label="Close modal"
                    className="w-8 h-8 rounded-lg border border-[#E5E2DC] text-[#44474E] hover:text-[#000D21] hover:bg-[#FBF9F5] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </motion.button>
                </div>
              </div>

              {/* Animated Navigation Tabs */}
              <nav aria-label="Route editor sections" className="flex items-center gap-6">
                <button
                  type="button"
                  onClick={() => setActiveTab('details')}
                  className={`relative py-2.5 text-[13px] inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none ${
                    activeTab === 'details'
                      ? 'font-semibold text-[#0B2341]'
                      : 'font-medium text-[#44474E] hover:text-[#000D21]'
                  }`}
                >
                  <span>Route Details</span>
                  {detailsDirty && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-[#FC7728]"
                      title="Unsaved route details"
                    />
                  )}
                  {activeTab === 'details' && (
                    <motion.span
                      layoutId="route-editor-tab-underline"
                      transition={prefersReduced ? { duration: 0 } : ADMIN_SPRING}
                      className="absolute inset-x-0 bottom-0 h-0.5 bg-[#0B2341] rounded-full"
                    />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('stops')}
                  className={`relative py-2.5 text-[13px] inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none ${
                    activeTab === 'stops'
                      ? 'font-semibold text-[#0B2341]'
                      : 'font-medium text-[#44474E] hover:text-[#000D21]'
                  }`}
                >
                  <span>Stop Sequence</span>
                  <span className="px-1.5 py-0.5 rounded-md text-[11px] font-semibold tabular-nums bg-[#F5F3EF] text-[#000D21]">
                    {timeline.length}
                  </span>
                  {stopsDirty && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-[#FC7728]"
                      title="Unsaved stop sequence"
                    />
                  )}
                  {activeTab === 'stops' && (
                    <motion.span
                      layoutId="route-editor-tab-underline"
                      transition={prefersReduced ? { duration: 0 } : ADMIN_SPRING}
                      className="absolute inset-x-0 bottom-0 h-0.5 bg-[#0B2341] rounded-full"
                    />
                  )}
                </button>
              </nav>
            </header>

            {/* Unsaved Changes Guard Banner */}
            <AnimatePresence>
              {confirmDiscard && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.16, ease: ADMIN_STANDARD_EASE }}
                  className="bg-[#FFF7F0] border-b border-[#FC7728]/35 px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 overflow-hidden shrink-0"
                >
                  <div className="flex items-center gap-2 text-[13px] font-medium text-[#341000]">
                    <AlertTriangle className="w-4 h-4 text-[#A04100] shrink-0" />
                    <span>
                      You have unsaved changes
                      {detailsDirty && stopsDirty
                        ? ' in Route Details and Stop Sequence'
                        : detailsDirty
                          ? ' in Route Details'
                          : ' in Stop Sequence'}
                      . Discard them?
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDiscard(false)
                        setPendingSwitchRouteId(null)
                      }}
                      className="h-8 px-3 rounded-lg border border-[#E5E2DC] bg-white text-[12px] font-semibold text-[#000D21] hover:bg-[#FBF9F5] cursor-pointer"
                    >
                      Keep Editing
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const targetSwitch = pendingSwitchRouteId
                        setConfirmDiscard(false)
                        setPendingSwitchRouteId(null)
                        if (targetSwitch) {
                          onSwitchRoute(targetSwitch)
                        } else {
                          onClose()
                        }
                      }}
                      className="h-8 px-3 rounded-lg bg-[#BA1A1A] text-white text-[12px] font-semibold hover:bg-[#93000A] cursor-pointer"
                    >
                      Discard Changes
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-4 admin-table-scroll">
              {loadingDetail && (
                <div className="space-y-4" aria-busy="true">
                  <div className="h-12 rounded-xl bg-[#F5F3EF] animate-pulse" />
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="h-16 rounded-xl bg-[#F5F3EF] animate-pulse" />
                    <div className="h-16 rounded-xl bg-[#F5F3EF] animate-pulse" />
                    <div className="h-16 rounded-xl bg-[#F5F3EF] animate-pulse" />
                    <div className="h-16 rounded-xl bg-[#F5F3EF] animate-pulse" />
                  </div>
                </div>
              )}

              {detailError && !loadingDetail && (
                <div className="rounded-xl bg-[#FFDAD6] border border-[#BA1A1A]/35 p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[13px] text-[#93000A]">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>
                      {detailErrObj instanceof Error
                        ? detailErrObj.message
                        : 'Failed to load route record.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void refetchDetail()}
                    className="px-3 py-1.5 rounded-lg bg-white text-xs font-semibold text-[#93000A] border border-[#BA1A1A]/30 cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              )}

              {!loadingDetail && !detailError && detail && (
                <>
                  {/* Compact Route Summary Strip */}
                  <div className="rounded-xl border border-[#E5E2DC] bg-[#F5F3EF]/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]">
                    <div className="flex flex-wrap items-center gap-2 font-medium text-[#000D21] min-w-0">
                      <span className="text-[#44474E] text-[12px]">Corridor:</span>
                      <RouteCorridorText
                        origin={resolvedOriginName}
                        destination={resolvedDestName}
                        direction={watchedDir}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-[12px] text-[#44474E] tabular-nums">
                      <span>
                        Direction:{' '}
                        <strong className="text-[#000D21] font-semibold">{watchedDir}</strong>
                      </span>
                      <span>
                        Stops:{' '}
                        <strong className="text-[#000D21] font-semibold">{timeline.length}</strong>
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          watchedStatus === 'VERIFIED' ? 'text-[#00522C]' : 'text-[#A04100]'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        {VERIFICATION_LABELS[watchedStatus] ?? watchedStatus}
                      </span>
                    </div>
                  </div>

                  {/* Sibling Directions Quick Switch */}
                  {siblingDirections.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-[12px]">
                      <span className="text-[#44474E]">Sibling directions:</span>
                      {siblingDirections.map((sib) => {
                        const sibId = String(sib.route_id ?? '')
                        return (
                          <button
                            key={sibId}
                            type="button"
                            onClick={() => attemptSwitchSibling(sibId)}
                            className="px-2.5 py-0.5 rounded-full bg-[#EFF3F7] text-[#0B2341] font-semibold hover:bg-[#DCE7F4] transition-colors cursor-pointer"
                          >
                            {String(sib.direction)}: {String(sib.public_route_number ?? sibId)}
                          </button>
                        )
                      })}
                    </div>
                  )}

                  {/* Feedback Banner */}
                  <AnimatePresence>
                    {feedback && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.16, ease: ADMIN_EASE }}
                        role={feedback.type === 'err' ? 'alert' : 'status'}
                        className={`rounded-xl px-4 py-3 border flex items-center justify-between gap-2 text-[13px] font-medium ${
                          feedback.type === 'ok'
                            ? 'border-[#00522C]/25 bg-[#E3F6EC] text-[#00522C]'
                            : 'border-[#BA1A1A]/35 bg-[#FFDAD6] text-[#93000A]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          {feedback.type === 'ok' ? (
                            <Check className="w-4 h-4 shrink-0" />
                          ) : (
                            <AlertCircle className="w-4 h-4 shrink-0" />
                          )}
                          <span>{feedback.text}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setFeedback(null)}
                          className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
                          aria-label="Dismiss message"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Tab Content Crossfade */}
                  <AnimatePresence mode="wait">
                    {activeTab === 'details' ? (
                      <motion.form
                        key="tab-details"
                        id="route-details-form"
                        onSubmit={handleSubmit(handleSaveDetails)}
                        initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReduced ? undefined : { opacity: 0, y: -6 }}
                        transition={{ duration: 0.18, ease: ADMIN_STANDARD_EASE }}
                        className="space-y-5"
                        noValidate
                      >
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <label
                              htmlFor="route-id-input"
                              className="block text-[13px] font-medium text-[#000D21]"
                            >
                              Route ID
                            </label>
                            <input
                              id="route-id-input"
                              type="text"
                              value={routeId}
                              readOnly
                              className="w-full h-11 px-3 rounded-lg border border-[#E5E2DC] bg-[#F5F3EF] text-[13px] font-mono text-[#44474E] cursor-not-allowed focus:outline-none"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label
                              htmlFor="route-number-input"
                              className="block text-[13px] font-medium text-[#000D21]"
                            >
                              Public Route Number <span className="text-[#BA1A1A]">*</span>
                            </label>
                            <input
                              id="route-number-input"
                              type="text"
                              {...register('publicRouteNumber')}
                              className="w-full h-11 px-3 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-semibold text-[#000D21] focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none"
                            />
                            {(errors.publicRouteNumber?.message ||
                              fieldErrors.public_route_number) && (
                              <p className="text-[11px] font-medium text-[#BA1A1A]">
                                {errors.publicRouteNumber?.message ??
                                  fieldErrors.public_route_number}
                              </p>
                            )}
                          </div>

                          <div className="space-y-1.5">
                            <label
                              htmlFor="direction-select"
                              className="block text-[13px] font-medium text-[#000D21]"
                            >
                              Direction
                            </label>
                            <select
                              id="direction-select"
                              {...register('direction')}
                              className="w-full h-11 px-3 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none"
                            >
                              <option value="UP">UP (Outbound)</option>
                              <option value="DOWN">DOWN (Return)</option>
                              <option value="CIRCULAR">
                                CIRCULAR (Bidirectional ⇄ Both Ways)
                              </option>
                            </select>
                          </div>

                          <div className="space-y-1.5">
                            <label
                              htmlFor="verification-select"
                              className="block text-[13px] font-medium text-[#000D21]"
                            >
                              Verification Status
                            </label>
                            <select
                              id="verification-select"
                              {...register('verificationStatus')}
                              className="w-full h-11 px-3 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none"
                            >
                              <option value="VERIFIED">Verified</option>
                              <option value="PARTIAL">Partial</option>
                              <option value="DIRECTORY_ONLY">Directory only</option>
                              <option value="UNVERIFIED">Unverified</option>
                            </select>
                          </div>

                          <div className="space-y-1.5">
                            <label
                              htmlFor="category-input"
                              className="block text-[13px] font-medium text-[#000D21]"
                            >
                              Service Category <span className="text-[#BA1A1A]">*</span>
                            </label>
                            <input
                              id="category-input"
                              type="text"
                              {...register('serviceCategory')}
                              className="w-full h-11 px-3 rounded-lg border border-[#E5E2DC] bg-white text-[13px] text-[#000D21] focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none"
                            />
                            {(errors.serviceCategory?.message || fieldErrors.service_category) && (
                              <p className="text-[11px] font-medium text-[#BA1A1A]">
                                {errors.serviceCategory?.message ?? fieldErrors.service_category}
                              </p>
                            )}
                          </div>

                          <div className="space-y-1.5">
                            <label
                              htmlFor="revision-input"
                              className="block text-[13px] font-medium text-[#000D21]"
                            >
                              Revision &amp; Source
                            </label>
                            <div className="grid grid-cols-3 gap-2">
                              <input
                                id="revision-input"
                                type="text"
                                value={`v${detail.revision}`}
                                readOnly
                                className="h-11 px-3 rounded-lg border border-[#E5E2DC] bg-[#F5F3EF] text-[13px] font-mono text-[#44474E] cursor-not-allowed focus:outline-none"
                              />
                              <input
                                aria-label="Source ID"
                                placeholder="Source ID"
                                {...register('sourceId')}
                                className="col-span-2 h-11 px-3 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-mono text-[#000D21] focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none"
                              />
                            </div>
                          </div>

                          {/* Termini Pickers */}
                          <div className="md:col-span-2 rounded-xl border border-[#E5E2DC] bg-[#FBF9F5]/65 p-3.5 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[12px] font-semibold text-[#000D21]">
                                Source &amp; Destination Endpoints
                              </span>
                              <input
                                type="search"
                                value={endpointStopFilter}
                                onChange={(e) => setEndpointStopFilter(e.target.value)}
                                placeholder="Search stop directory…"
                                aria-label="Filter endpoint stops"
                                className="h-8 w-56 rounded-lg border border-[#E5E2DC] bg-white px-2.5 text-[12px] text-[#000D21] focus:border-[#0B2341] focus:outline-none"
                              />
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              <div className="space-y-1">
                                <label
                                  htmlFor="source-stop-select"
                                  className="block text-[12px] font-medium text-[#44474E]"
                                >
                                  Source Endpoint <span className="text-[#BA1A1A]">*</span>
                                </label>
                                <select
                                  id="source-stop-select"
                                  {...register('originStopId')}
                                  className="w-full h-10 px-3 rounded-lg border border-[#E5E2DC] bg-white text-[13px] text-[#000D21] focus:border-[#0B2341] focus:outline-none"
                                >
                                  {endpointOptions.map((opt) => (
                                    <option key={opt.stopId} value={opt.stopId}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div className="space-y-1">
                                <label
                                  htmlFor="dest-stop-select"
                                  className="block text-[12px] font-medium text-[#44474E]"
                                >
                                  Destination Endpoint <span className="text-[#BA1A1A]">*</span>
                                </label>
                                <select
                                  id="dest-stop-select"
                                  {...register('destinationStopId')}
                                  className="w-full h-10 px-3 rounded-lg border border-[#E5E2DC] bg-white text-[13px] text-[#000D21] focus:border-[#0B2341] focus:outline-none"
                                >
                                  {endpointOptions.map((opt) => (
                                    <option key={opt.stopId} value={opt.stopId}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          </div>

                          <div className="md:col-span-2 space-y-1.5">
                            <label
                              htmlFor="via-summary"
                              className="block text-[13px] font-medium text-[#000D21]"
                            >
                              Via Summary
                            </label>
                            <textarea
                              id="via-summary"
                              rows={3}
                              {...register('viaSummary')}
                              className="w-full p-3 rounded-lg border border-[#E5E2DC] bg-white text-[13px] text-[#000D21] leading-relaxed focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none"
                            />
                            <p className="text-[11px] text-[#44474E]">
                              Displayed on search results and route cards to help passengers identify
                              major intermediate corridors.
                            </p>
                          </div>
                        </div>

                        <CustomFieldsSection
                          resourceType="bus_routes"
                          values={customFields}
                          fieldErrors={fieldErrors}
                          onChange={(next) => {
                            setCustomFields(next)
                            setCustomDirty(true)
                          }}
                        />

                        {linkedServices.length > 0 && (
                          <div className="rounded-xl border border-[#E5E2DC] bg-[#FBF9F5]/65 p-3.5 space-y-2">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#44474E]">
                              Attached Commercial Bus Service
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                              <div>
                                <span className="font-semibold text-[#000D21]">
                                  {String(linkedServices[0].published_bus_name ?? '')}
                                </span>
                                <span className="text-[#44474E] ml-2">
                                  · {String(linkedServices[0].operator_name ?? '')} · ₹
                                  {String(linkedServices[0].min_fare_inr ?? '0')}
                                </span>
                              </div>
                              <Link
                                to={`/admin/services/${encodeURIComponent(routeId)}/edit`}
                                className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#0B2341] hover:underline"
                              >
                                <span>Open Service Composer</span>
                                <ExternalLink className="w-3 h-3" />
                              </Link>
                            </div>
                          </div>
                        )}
                      </motion.form>
                    ) : (
                      <motion.div
                        key="tab-stops"
                        initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReduced ? undefined : { opacity: 0, y: -6 }}
                        transition={{ duration: 0.18, ease: ADMIN_STANDARD_EASE }}
                        className="space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="text-[14px] font-semibold text-[#000D21]">
                              Ordered Stop Timeline ({timeline.length})
                            </h3>
                            <p className="text-[12px] text-[#44474E]">
                              Drag handles or use arrow buttons (Alt + ↑/↓) to reorder 1..N. Removing a stop only detaches it from this route.
                            </p>
                          </div>
                          {timeline.length >= 2 && (
                            <motion.button
                              type="button"
                              whileTap={{ scale: ADMIN_TAP_SCALE }}
                              onClick={reverseTimeline}
                              className="h-8 px-3 rounded-lg border border-[#E5E2DC] bg-white text-[12px] font-medium text-[#000D21] hover:bg-[#FBF9F5] inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <ArrowLeftRight className="w-3.5 h-3.5 text-[#A04100]" />
                              <span>Reverse Order</span>
                            </motion.button>
                          )}
                        </div>

                        {/* Vertical Timeline */}
                        {timeline.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-[#CFCAC0] bg-[#FBF9F5]/60 px-4 py-8 text-center space-y-1.5">
                            <p className="text-[14px] font-semibold text-[#000D21]">
                              No ordered stops sequenced yet
                            </p>
                            <p className="text-[12.5px] text-[#44474E]">
                              Search the West Bengal bus stops catalog below and append stops in travel order.
                            </p>
                          </div>
                        ) : (
                          <div className="relative space-y-2">
                            {timeline.map((row, idx) => {
                              const isDragging = dragIdx === idx
                              const isEndpoint = idx === 0 || idx === timeline.length - 1
                              return (
                                <motion.div
                                  key={row.instanceId}
                                  layout={animateTimelineLayout ? 'position' : false}
                                  transition={ADMIN_DRAWER_SPRING}
                                  draggable
                                  onDragStart={() => setDragIdx(idx)}
                                  onDragOver={(e) => e.preventDefault()}
                                  onDrop={() => {
                                    if (dragIdx === null || dragIdx === idx) return
                                    const copy = [...timeline]
                                    const [moved] = copy.splice(dragIdx, 1)
                                    copy.splice(idx, 0, moved)
                                    const next = renumberRows(copy)
                                    setTimeline(next)
                                    setStopsDirty(true)
                                    syncEndpointsFromTimeline(next)
                                    setDragIdx(null)
                                  }}
                                  onDragEnd={() => setDragIdx(null)}
                                  className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-shadow ${
                                    isDragging
                                      ? 'bg-white border-[#0B2341] shadow-lg ring-2 ring-[#0B2341]/15 scale-[1.01]'
                                      : 'bg-[#FBF9F5]/75 border-[#E5E2DC] hover:bg-white'
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <button
                                      type="button"
                                      aria-label={`Reorder stop ${idx + 1}: ${row.stopName}. Press Alt+Up or Alt+Down to move.`}
                                      onKeyDown={(e) => {
                                        if (e.altKey && e.key === 'ArrowUp') {
                                          e.preventDefault()
                                          moveTimelineRow(idx, -1)
                                        } else if (e.altKey && e.key === 'ArrowDown') {
                                          e.preventDefault()
                                          moveTimelineRow(idx, 1)
                                        }
                                      }}
                                      className="p-1 rounded text-[#44474E] hover:text-[#0B2341] cursor-grab active:cursor-grabbing shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                                    >
                                      <GripVertical className="w-4 h-4" />
                                    </button>

                                    <span
                                      className={`w-7 h-7 rounded-full text-[11px] font-bold inline-flex items-center justify-center shrink-0 tabular-nums ${
                                        isEndpoint
                                          ? 'bg-[#0B2341] text-white'
                                          : 'bg-white border border-[#E5E2DC] text-[#0B2341]'
                                      }`}
                                    >
                                      {idx + 1}
                                    </span>

                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2">
                                        <span className="text-[13px] font-semibold text-[#000D21] truncate">
                                          {row.stopName}
                                        </span>
                                        {idx === 0 && (
                                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#0B2341]/8 text-[#0B2341]">
                                            Origin
                                          </span>
                                        )}
                                        {idx === timeline.length - 1 && timeline.length > 1 && (
                                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#FFF7F0] text-[#A04100] border border-[#FC7728]/30">
                                            Destination
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[11px] font-mono text-[#44474E] truncate">
                                        {row.stopId}
                                        {row.district ? ` · ${row.district}` : ''}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2.5 shrink-0 ml-auto">
                                    <label className="inline-flex items-center gap-1.5 text-[12px] text-[#000D21] cursor-pointer select-none">
                                      <input
                                        type="checkbox"
                                        checked={row.pickupAllowed}
                                        onChange={(e) => {
                                          setTimeline((prev) =>
                                            prev.map((item) =>
                                              item.instanceId === row.instanceId
                                                ? { ...item, pickupAllowed: e.target.checked }
                                                : item,
                                            ),
                                          )
                                          setStopsDirty(true)
                                        }}
                                        className="w-4 h-4 rounded border-[#CFCAC0] accent-[#0B2341] cursor-pointer"
                                      />
                                      <span>Board</span>
                                    </label>

                                    <label className="inline-flex items-center gap-1.5 text-[12px] text-[#000D21] cursor-pointer select-none">
                                      <input
                                        type="checkbox"
                                        checked={row.dropoffAllowed}
                                        onChange={(e) => {
                                          setTimeline((prev) =>
                                            prev.map((item) =>
                                              item.instanceId === row.instanceId
                                                ? { ...item, dropoffAllowed: e.target.checked }
                                                : item,
                                            ),
                                          )
                                          setStopsDirty(true)
                                        }}
                                        className="w-4 h-4 rounded border-[#CFCAC0] accent-[#0B2341] cursor-pointer"
                                      />
                                      <span>Drop-off</span>
                                    </label>

                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={idx === 0}
                                        onClick={() => moveTimelineRow(idx, -1)}
                                        className="w-7 h-7 rounded-md border border-[#E5E2DC] bg-white text-[#000D21] hover:bg-[#F5F3EF] inline-flex items-center justify-center disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                                        aria-label={`Move ${row.stopName} up`}
                                      >
                                        <ArrowUp className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={idx === timeline.length - 1}
                                        onClick={() => moveTimelineRow(idx, 1)}
                                        className="w-7 h-7 rounded-md border border-[#E5E2DC] bg-white text-[#000D21] hover:bg-[#F5F3EF] inline-flex items-center justify-center disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                                        aria-label={`Move ${row.stopName} down`}
                                      >
                                        <ArrowDown className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => removeTimelineRow(row.instanceId)}
                                        className="w-7 h-7 rounded-md text-[#BA1A1A] hover:bg-[#FFDAD6]/60 inline-flex items-center justify-center cursor-pointer"
                                        aria-label={`Remove ${row.stopName} from route`}
                                        title="Remove stop visit (master stop remains in database)"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                </motion.div>
                              )
                            })}
                          </div>
                        )}

                        {/* Append Stop Picker */}
                        <div className="pt-3 border-t border-[#E5E2DC] space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12.5px] font-semibold text-[#000D21]">
                              Append Stop to Route
                            </span>
                            <span className="text-[11px] text-[#44474E]">
                              Repeated stops are supported for circular corridors
                            </span>
                          </div>

                          <div className="relative">
                            <Search className="w-4 h-4 text-[#44474E]/75 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              type="search"
                              value={stopQuery}
                              onChange={(e) => setStopQuery(e.target.value)}
                              placeholder="Type stop name, locality, district, or ID…"
                              aria-label="Search stops to append"
                              className="w-full h-9 rounded-lg border border-[#E5E2DC] bg-[#FBF9F5]/50 pl-9 pr-3 text-[13px] text-[#000D21] focus:bg-white focus:border-[#0B2341] focus:outline-none"
                            />
                          </div>

                          <div className="max-h-44 overflow-y-auto border border-[#E5E2DC] rounded-xl divide-y divide-[#E5E2DC]/80 admin-table-scroll bg-white">
                            {loadingAppendStops && (
                              <div className="p-3 text-[12px] text-[#44474E]">
                                Searching stops catalog…
                              </div>
                            )}
                            {!loadingAppendStops && (appendStopsData?.items ?? []).length === 0 && (
                              <div className="p-3 text-[12px] text-[#44474E]">
                                No stops matched “{stopQuery}”.
                              </div>
                            )}
                            {(appendStopsData?.items ?? []).map((st) => {
                              const sid = String(st.stop_id ?? '')
                              const sname = String(st.stop_name ?? sid)
                              const sdistrict = st.district ? String(st.district) : ''
                              return (
                                <button
                                  key={sid}
                                  type="button"
                                  onClick={() => {
                                    const next = renumberRows([
                                      ...timeline,
                                      {
                                        instanceId: nextInstanceId(),
                                        stopSequence: timeline.length + 1,
                                        stopId: sid,
                                        stopName: sname,
                                        district: sdistrict,
                                        pickupAllowed: true,
                                        dropoffAllowed: true,
                                      },
                                    ])
                                    setTimeline(next)
                                    setStopsDirty(true)
                                    syncEndpointsFromTimeline(next)
                                  }}
                                  className="w-full px-3.5 py-2 text-left text-[12.5px] hover:bg-[#FBF9F5] flex items-center justify-between gap-2 cursor-pointer"
                                >
                                  <span className="min-w-0 truncate">
                                    <span className="font-semibold text-[#000D21]">{sname}</span>
                                    {sdistrict && (
                                      <span className="text-[#44474E]"> ({sdistrict})</span>
                                    )}
                                    <span className="ml-2 font-mono text-[11px] text-[#44474E]">
                                      {sid}
                                    </span>
                                  </span>
                                  <span className="text-[#A04100] font-semibold inline-flex items-center gap-1 shrink-0">
                                    <Plus className="w-3.5 h-3.5" /> Append
                                  </span>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </>
              )}
            </div>

            {/* Sticky Modal Footer */}
            <footer className="px-5 sm:px-6 py-3.5 border-t border-[#E5E2DC] bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="text-[12px] text-[#44474E]">
                {activeTab === 'stops' && timeline.length === 0
                  ? 'Add at least 1 stop before saving the stop sequence.'
                  : hasUnsavedChanges
                    ? 'Unsaved edits are preserved when switching tabs.'
                    : 'All route changes are revision-checked.'}
              </div>

              <div className="flex items-center gap-2.5 ml-auto">
                <motion.button
                  type="button"
                  whileTap={{ scale: ADMIN_TAP_SCALE }}
                  onClick={() => attemptClose()}
                  disabled={savingMeta || savingStops}
                  className="h-9 px-4 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] hover:bg-[#FBF9F5] cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </motion.button>

                {activeTab === 'details' ? (
                  <motion.button
                    type="submit"
                    form="route-details-form"
                    whileTap={{ scale: ADMIN_TAP_SCALE }}
                    disabled={savingMeta || loadingDetail || detailError}
                    className="h-9 px-4 rounded-lg bg-[#0B2341] text-white text-[13px] font-medium hover:bg-[#0D284B] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {savingMeta ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Check className="w-4 h-4" />
                    )}
                    <span>{savingMeta ? 'Saving…' : 'Save Route Details'}</span>
                  </motion.button>
                ) : (
                  <motion.button
                    type="button"
                    whileTap={{ scale: ADMIN_TAP_SCALE }}
                    disabled={savingStops || loadingDetail || detailError || timeline.length === 0}
                    onClick={() => void handleSaveStopSequence()}
                    className="h-9 px-4 rounded-lg bg-[#0B2341] text-white text-[13px] font-medium hover:bg-[#0D284B] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {savingStops ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5 text-[#FC7728]" />
                    )}
                    <span>{savingStops ? 'Saving Sequence…' : 'Save Stop Sequence'}</span>
                  </motion.button>
                )}
              </div>
            </footer>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
