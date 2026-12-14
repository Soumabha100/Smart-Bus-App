import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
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
  Building2,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  MapPin,
  Plus,
  Route as RouteIcon,
  ShieldAlert,
  X,
} from 'lucide-react'
import { adminApi, AdminApiError } from '../api/adminApi'
import { useAdminAuth } from '../auth/adminAuthHook'
import { CustomFieldsSection } from './CustomFieldsSection'
import { RouteDirectionBadge } from './RouteDirectionBadge'
import { copyToClipboard } from '../utils/copyToClipboard'
import { encodeStopCityKey } from '../utils/compositeKey'
import { getFocusableElements } from '../utils/modalFocus'
import {
  ADMIN_DRAWER_SPRING,
  ADMIN_EASE,
  ADMIN_EXIT_EASE,
  ADMIN_STANDARD_EASE,
  ADMIN_TAP_SCALE,
} from './adminMotionConfig'

const LazyStopLocationPreview = lazy(() => import('./StopLocationPreview'))

const stopFormSchema = z.object({
  stopId: z
    .string()
    .trim()
    .max(80, 'Stop ID cannot exceed 80 characters.')
    .refine(
      (val) => val === '' || /^[A-Za-z0-9_-]{2,80}$/.test(val),
      'Use 2–80 letters, numbers, underscores, or hyphens.',
    ),
  stopName: z
    .string()
    .trim()
    .min(1, 'Stop name is required.')
    .max(160, 'Stop name cannot exceed 160 characters.'),
  locality: z
    .string()
    .trim()
    .min(1, 'Locality is required.')
    .max(160, 'Locality cannot exceed 160 characters.'),
  district: z
    .string()
    .trim()
    .min(1, 'District is required.')
    .max(120, 'District cannot exceed 120 characters.'),
  stateName: z
    .string()
    .trim()
    .min(1, 'State is required.')
    .max(120, 'State cannot exceed 120 characters.'),
  latitude: z
    .string()
    .trim()
    .min(1, 'Latitude is required.')
    .refine((v) => {
      const n = Number(v)
      return Number.isFinite(n) && n >= -90 && n <= 90
    }, 'Latitude must be between -90 and 90.'),
  longitude: z
    .string()
    .trim()
    .min(1, 'Longitude is required.')
    .refine((v) => {
      const n = Number(v)
      return Number.isFinite(n) && n >= -180 && n <= 180
    }, 'Longitude must be between -180 and 180.'),
})

type StopFormValues = z.infer<typeof stopFormSchema>

export interface StopConflictInfo {
  message: string
  rev?: number
  state?: Record<string, unknown>
}

interface StopFormModalProps {
  open: boolean
  mode: 'create' | 'edit'
  stopKey: string | null
  reloadNonce?: number
  visibleStops?: Array<Record<string, unknown>>
  onClose: () => void
  onSaved: (info: { mode: 'create' | 'edit'; stopName: string; stopId: string }) => void
  onConflict: (conflict: StopConflictInfo) => void
}

export function StopFormModal({
  open,
  mode,
  stopKey,
  reloadNonce = 0,
  visibleStops = [],
  onClose,
  onSaved,
  onConflict,
}: StopFormModalProps) {
  const { user } = useAdminAuth()
  const queryClient = useQueryClient()
  const prefersReduced = useReducedMotion()
  const modalRef = useRef<HTMLDivElement | null>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)

  const [activeTab, setActiveTab] = useState<'details' | 'relations'>('details')
  const [customFields, setCustomFields] = useState<Record<string, unknown>>({})
  const [customDirty, setCustomDirty] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [copiedId, setCopiedId] = useState(false)

  // Relationship tab state (mapped cities)
  const [selectedCityToAdd, setSelectedCityToAdd] = useState('')
  const [mappingBusy, setMappingBusy] = useState(false)
  const [relationFeedback, setRelationFeedback] = useState<{
    type: 'ok' | 'err'
    text: string
  } | null>(null)
  const [unlinkTarget, setUnlinkTarget] = useState<{
    cityId: string
    cityName: string
  } | null>(null)
  const [unlinkPassword, setUnlinkPassword] = useState('')
  const [showUnlinkPw, setShowUnlinkPw] = useState(false)
  const [unlinkBusy, setUnlinkBusy] = useState(false)

  const {
    data: detail,
    isLoading: loadingDetail,
    isError: detailError,
    error: detailErrObj,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: ['admin-stop-detail', stopKey, reloadNonce],
    queryFn: () => adminApi.getRecord('bus_stops', stopKey!),
    enabled: open && mode === 'edit' && Boolean(stopKey),
  })

  const { data: allCitiesData } = useQuery({
    queryKey: ['admin-cities-picker'],
    queryFn: () => adminApi.listResource('bus_cities', { size: 50, sortBy: 'city_name', sortDir: 'asc' }),
    enabled: open && mode === 'edit',
  })

  const openSessionKey = open ? `${mode}:${stopKey ?? 'new'}` : ''
  const [prevOpenSessionKey, setPrevOpenSessionKey] = useState(openSessionKey)
  if (openSessionKey !== prevOpenSessionKey) {
    setPrevOpenSessionKey(openSessionKey)
    if (open) {
      setActiveTab('details')
      setConfirmDiscard(false)
      setServerError(null)
      setFieldErrors({})
      setSelectedCityToAdd('')
      setRelationFeedback(null)
      setUnlinkTarget(null)
      setUnlinkPassword('')
    }
  }

  const syncedFormValues = useMemo<StopFormValues>(() => {
    if (mode === 'create' || !detail) {
      return {
        stopId: '',
        stopName: '',
        locality: '',
        district: '',
        stateName: 'West Bengal',
        latitude: '',
        longitude: '',
      }
    }
    const d = detail.data
    return {
      stopId: String(d.stop_id ?? stopKey ?? ''),
      stopName: String(d.stop_name ?? ''),
      locality: String(d.locality ?? ''),
      district: String(d.district ?? ''),
      stateName: String(d.state ?? 'West Bengal'),
      latitude: d.latitude != null ? String(d.latitude) : '',
      longitude: d.longitude != null ? String(d.longitude) : '',
    }
  }, [mode, detail, stopKey])

  const syncKey = open
    ? `${mode}:${stopKey ?? 'new'}:${detail?.revision ?? 0}:${reloadNonce}`
    : ''

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<StopFormValues>({
    resolver: zodResolver(stopFormSchema),
    defaultValues: syncedFormValues,
    mode: 'onChange',
    shouldUnregister: false,
  })

  const [prevSyncKey, setPrevSyncKey] = useState('')
  useEffect(() => {
    if (!syncKey || syncKey === prevSyncKey) return
    setPrevSyncKey(syncKey)
    reset(syncedFormValues)
    setServerError(null)
    setFieldErrors({})
    setConfirmDiscard(false)
    setCustomDirty(false)
    setCustomFields(mode === 'edit' && detail ? detail.customValues ?? {} : {})
  }, [syncKey, prevSyncKey, reset, syncedFormValues, mode, detail])

  useEffect(() => {
    if (!open) {
      setPrevSyncKey('')
    }
  }, [open])

  // eslint-disable-next-line react-hooks/incompatible-library
  const watchedStopName = watch('stopName')
  const watchedLat = watch('latitude')
  const watchedLng = watch('longitude')

  const hasUnsavedChanges = isDirty || customDirty

  const probableDuplicateWarning = useMemo(() => {
    const trimmed = (watchedStopName ?? '').trim().toLowerCase()
    if (!trimmed || visibleStops.length === 0) return null
    const match = visibleStops.find(
      (s) =>
        String(s.stop_name ?? '').trim().toLowerCase() === trimmed &&
        String(s.stop_id ?? '') !== stopKey,
    )
    return match
      ? `Probable duplicate stop name detected: ${String(match.stop_name)} (${String(match.stop_id)})`
      : null
  }, [watchedStopName, visibleStops, stopKey])

  const attemptClose = useCallback(() => {
    if (isSubmitting || mappingBusy || unlinkBusy) return
    if (hasUnsavedChanges && !confirmDiscard) {
      setConfirmDiscard(true)
      return
    }
    setConfirmDiscard(false)
    onClose()
  }, [isSubmitting, mappingBusy, unlinkBusy, hasUnsavedChanges, confirmDiscard, onClose])

  // Focus capture, trap, Escape-to-close, focus restoration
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

  const mappedCities = useMemo(
    () => detail?.relationships?.cities ?? [],
    [detail?.relationships?.cities],
  )
  const affectedRoutes = useMemo(
    () => detail?.relationships?.routes ?? [],
    [detail?.relationships?.routes],
  )

  const mappedCityIds = useMemo(
    () => new Set(mappedCities.map((c) => String(c.city_id ?? ''))),
    [mappedCities],
  )

  const unmappedCityOptions = useMemo(() => {
    return (allCitiesData?.items ?? []).filter(
      (c) => !mappedCityIds.has(String(c.city_id ?? '')),
    )
  }, [allCitiesData?.items, mappedCityIds])

  const handleCopyId = async () => {
    if (mode !== 'edit' || !stopKey) return
    if (await copyToClipboard(stopKey)) {
      setCopiedId(true)
      window.setTimeout(() => setCopiedId(false), 1400)
    }
  }

  const onSubmit = async (values: StopFormValues) => {
    setServerError(null)
    setFieldErrors({})

    const body = {
      ...(mode === 'create'
        ? { stop_id: values.stopId.trim().toUpperCase() || undefined }
        : {}),
      stop_name: values.stopName.trim(),
      locality: values.locality.trim(),
      district: values.district.trim(),
      state: values.stateName.trim() || 'West Bengal',
      latitude: Number(values.latitude),
      longitude: Number(values.longitude),
      customFields,
    }

    try {
      if (mode === 'create') {
        const created = await adminApi.createRecord('bus_stops', body)
        onSaved({
          mode: 'create',
          stopName: values.stopName.trim(),
          stopId: String(created.key || values.stopId.trim().toUpperCase()),
        })
      } else if (stopKey && detail) {
        await adminApi.updateRecord('bus_stops', stopKey, detail.revision, body)
        onSaved({
          mode: 'edit',
          stopName: values.stopName.trim(),
          stopId: stopKey,
        })
      }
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
        setServerError(error.message)
        setActiveTab('details')
      } else {
        setServerError(error instanceof Error ? error.message : 'Failed to save stop.')
        setActiveTab('details')
      }
    }
  }

  const onValidationError = () => {
    // Ensure admin sees inline field errors if clicking Save while viewing Tab 2
    setActiveTab('details')
  }

  const refreshStopRelations = async () => {
    await refetchDetail()
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-stops'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-stops-scan'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-cities'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] }),
    ])
  }

  const handleAddCityMapping = async () => {
    if (!stopKey || !selectedCityToAdd || mappingBusy) return
    setMappingBusy(true)
    setRelationFeedback(null)
    try {
      await adminApi.createRecord('bus_stop_cities', {
        stop_id: stopKey,
        city_id: selectedCityToAdd,
      })
      const addedCity = unmappedCityOptions.find(
        (c) => String(c.city_id) === selectedCityToAdd,
      )
      setSelectedCityToAdd('')
      await refreshStopRelations()
      setRelationFeedback({
        type: 'ok',
        text: `Mapped "${String(addedCity?.city_name ?? selectedCityToAdd)}" to ${watchedStopName || stopKey}.`,
      })
    } catch (err) {
      setRelationFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to map city to stop.',
      })
    } finally {
      setMappingBusy(false)
    }
  }

  const handleConfirmUnlinkCity = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!stopKey || !unlinkTarget || !unlinkPassword || unlinkBusy) return
    setUnlinkBusy(true)
    setRelationFeedback(null)
    const compositeKey = encodeStopCityKey(stopKey, unlinkTarget.cityId)
    try {
      const impact = await adminApi.deleteImpact('bus_stop_cities', compositeKey)
      const reauth = await adminApi.reauth(
        unlinkPassword,
        'DELETE:bus_stop_cities',
        compositeKey,
      )
      await adminApi.deleteRecord(
        'bus_stop_cities',
        compositeKey,
        reauth.reauthToken,
        impact.revision,
      )
      const removedName = unlinkTarget.cityName
      setUnlinkTarget(null)
      setUnlinkPassword('')
      await refreshStopRelations()
      setRelationFeedback({
        type: 'ok',
        text: `Detached "${removedName}" mapping from this stop. City master record remains intact.`,
      })
    } catch (err) {
      setRelationFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to detach city mapping. Verify owner password.',
      })
    } finally {
      setUnlinkBusy(false)
    }
  }

  if (typeof document === 'undefined') return null

  const headerTitle =
    mode === 'create'
      ? 'Add Bus Stop'
      : (watchedStopName?.trim() || String(detail?.data.stop_name ?? '') || 'Edit Stop')

  const isOwner = user?.role === 'OWNER'

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stop-modal-title"
        >
          {/* Subtle Navy Backdrop with 4px blur (200ms fade) */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReduced ? 0 : 0.2, ease: ADMIN_EASE }}
            onClick={() => attemptClose()}
            className="fixed inset-0 bg-[#0B2341]/45 backdrop-blur-[4px]"
            aria-hidden="true"
          />

          {/* Centered Modal */}
          <motion.div
            ref={modalRef}
            initial={prefersReduced ? false : { opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReduced
                ? { opacity: 0 }
                : {
                    opacity: 0,
                    scale: 0.98,
                    transition: { duration: 0.18, ease: ADMIN_EXIT_EASE },
                  }
            }
            transition={prefersReduced ? { duration: 0 } : ADMIN_DRAWER_SPRING}
            className="relative z-10 w-[96vw] md:w-[70vw] max-w-[1100px] max-h-[85vh] rounded-[18px] bg-white border border-[#E5E2DC] shadow-[0_24px_64px_rgba(0,13,33,0.22)] flex flex-col overflow-hidden"
          >
            {/* Sticky Modal Header */}
            <header className="sticky top-0 z-10 bg-white border-b border-[#E5E2DC] px-6 pt-4 pb-0 shrink-0">
              <div className="flex items-start justify-between gap-4 pb-3.5">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#F5F3EF] border border-[#E5E2DC] text-[#0B2341] flex items-center justify-center shrink-0">
                    <MapPin className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2
                        id="stop-modal-title"
                        className="text-[18px] font-bold text-[#000D21] leading-tight"
                      >
                        {mode === 'create' ? 'Add Bus Stop' : 'Edit Stop'}
                      </h2>
                      {mode === 'edit' && (
                        <>
                          <span className="text-[#44474E]/50">·</span>
                          <span className="text-[16px] font-semibold text-[#0B2341] truncate max-w-[320px]">
                            {headerTitle}
                          </span>
                        </>
                      )}
                      {mode === 'edit' && detail && (
                        <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded-md bg-[#F5F3EF] text-[#44474E] border border-[#E5E2DC]">
                          v{detail.revision}
                        </span>
                      )}
                      {hasUnsavedChanges && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#FFF7F0] text-[#A04100] border border-[#FC7728]/30">
                          Unsaved changes
                        </span>
                      )}
                    </div>

                    {mode === 'edit' && stopKey ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="font-mono text-[12px] text-[#44474E] bg-[#F5F3EF] px-2 py-0.5 rounded border border-[#E5E2DC]">
                          {stopKey}
                        </code>
                        <button
                          type="button"
                          onClick={() => void handleCopyId()}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[12px] font-medium text-[#0B2341] hover:bg-[#F5F3EF] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                        >
                          {copiedId ? (
                            <span className="inline-flex items-center gap-1 text-[#00522C]">
                              <Check className="w-3.5 h-3.5" /> Copied
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1">
                              <Copy className="w-3.5 h-3.5" /> Copy
                            </span>
                          )}
                        </button>
                      </div>
                    ) : (
                      <p className="text-[12px] text-[#44474E]">
                        Register a verified stop or terminal with GPS coordinates in the West Bengal catalog.
                      </p>
                    )}
                  </div>
                </div>

                <motion.button
                  type="button"
                  whileTap={{ scale: ADMIN_TAP_SCALE }}
                  onClick={() => attemptClose()}
                  aria-label="Close modal"
                  className="w-8 h-8 rounded-lg border border-[#E5E2DC] text-[#44474E] hover:text-[#000D21] hover:bg-[#FBF9F5] flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                >
                  <X className="w-4 h-4" />
                </motion.button>
              </div>

              {/* Animated Navigation Tabs */}
              <nav aria-label="Stop editor sections" className="flex items-center gap-6">
                <button
                  type="button"
                  onClick={() => setActiveTab('details')}
                  className={`relative py-2.5 text-[13px] transition-colors cursor-pointer focus-visible:outline-none ${
                    activeTab === 'details'
                      ? 'font-semibold text-[#0B2341]'
                      : 'font-medium text-[#44474E] hover:text-[#000D21]'
                  }`}
                >
                  <span>Stop Details &amp; Location</span>
                  {activeTab === 'details' && (
                    <motion.span
                      layoutId="stop-editor-tab-underline"
                      transition={prefersReduced ? { duration: 0 } : ADMIN_DRAWER_SPRING}
                      className="absolute inset-x-0 bottom-0 h-0.5 bg-[#0B2341] rounded-full"
                    />
                  )}
                </button>

                {mode === 'edit' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('relations')}
                    className={`relative py-2.5 text-[13px] inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none ${
                      activeTab === 'relations'
                        ? 'font-semibold text-[#0B2341]'
                        : 'font-medium text-[#44474E] hover:text-[#000D21]'
                    }`}
                  >
                    <span>Cities &amp; Linked Routes</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${
                        activeTab === 'relations'
                          ? 'bg-[#0B2341]/10 text-[#0B2341]'
                          : 'bg-[#F5F3EF] text-[#000D21]'
                      }`}
                    >
                      {mappedCities.length} · {affectedRoutes.length}
                    </span>
                    {activeTab === 'relations' && (
                      <motion.span
                        layoutId="stop-editor-tab-underline"
                        transition={prefersReduced ? { duration: 0 } : ADMIN_DRAWER_SPRING}
                        className="absolute inset-x-0 bottom-0 h-0.5 bg-[#0B2341] rounded-full"
                      />
                    )}
                  </button>
                )}
              </nav>
            </header>

            {/* Unsaved Changes Guard Banner */}
            <AnimatePresence>
              {confirmDiscard && (
                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.16, ease: ADMIN_EASE }}
                  className="bg-[#FFF7F0] border-b border-[#FC7728]/30 px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0"
                >
                  <div className="flex items-center gap-2 text-[13px] text-[#341000]">
                    <AlertTriangle className="w-4 h-4 text-[#A04100] shrink-0" />
                    <span className="font-medium">
                      You have unsaved stop changes. Discard changes and close?
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDiscard(false)}
                      className="h-8 px-3 rounded-lg border border-[#E5E2DC] bg-white text-[12px] font-semibold text-[#000D21] hover:bg-[#FBF9F5] cursor-pointer"
                    >
                      Keep Editing
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDiscard(false)
                        onClose()
                      }}
                      className="h-8 px-3 rounded-lg bg-[#BA1A1A] text-white text-[12px] font-semibold hover:bg-[#93000A] cursor-pointer"
                    >
                      Discard Changes
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Independently Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5">
              {mode === 'edit' && loadingDetail && (
                <div className="space-y-4 py-2" aria-busy="true" aria-label="Loading stop details">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-7 space-y-4">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <div key={i} className="space-y-1.5 animate-pulse">
                          <div className="h-3.5 w-24 bg-[#F5F3EF] rounded" />
                          <div className="h-11 w-full bg-[#F5F3EF] rounded-lg" />
                        </div>
                      ))}
                    </div>
                    <div className="lg:col-span-5">
                      <div className="h-[280px] rounded-xl bg-[#F5F3EF] animate-pulse" />
                    </div>
                  </div>
                </div>
              )}

              {mode === 'edit' && detailError && (
                <div className="rounded-xl border border-[#BA1A1A]/30 bg-[#FFDAD6] p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-[13px] text-[#93000A] font-medium">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>
                      {detailErrObj instanceof Error
                        ? detailErrObj.message
                        : 'Failed to load stop record.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void refetchDetail()}
                    className="h-8 px-3 rounded-lg bg-[#0B2341] text-white text-[12px] font-semibold cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              )}

              {(mode === 'create' || (detail && !loadingDetail && !detailError)) && (
                <AnimatePresence mode="wait" initial={false}>
                  {activeTab === 'details' ? (
                    <motion.form
                      key="tab-details"
                      id="stop-details-form"
                      onSubmit={handleSubmit(onSubmit, onValidationError)}
                      initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                      transition={{ duration: 0.16, ease: ADMIN_STANDARD_EASE }}
                      className="space-y-5"
                    >
                      {probableDuplicateWarning && (
                        <div className="rounded-xl bg-[#FFF7F0] border border-[#A04100]/30 px-4 py-3 flex items-start gap-2.5 text-[13px] text-[#341000]">
                          <AlertTriangle className="w-4 h-4 text-[#A04100] shrink-0 mt-0.5" />
                          <span>{probableDuplicateWarning}</span>
                        </div>
                      )}

                      {serverError && (
                        <div className="rounded-xl bg-[#FFDAD6] border border-[#BA1A1A]/30 px-4 py-3 flex items-start gap-2.5 text-[13px] font-medium text-[#93000A]">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>{serverError}</span>
                        </div>
                      )}

                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                        {/* Left Section: Stop Information */}
                        <div className="lg:col-span-7 space-y-4">
                          <h3 className="text-[12px] font-semibold uppercase tracking-wider text-[#44474E]">
                            Stop Information
                          </h3>

                          {/* Stop ID */}
                          <div className="space-y-1.5">
                            <label
                              htmlFor="stop-id-field"
                              className="block text-[13px] font-medium text-[#000D21]"
                            >
                              Stop ID {mode === 'create' && <span className="text-[#44474E] font-normal">(optional)</span>}
                            </label>
                            <input
                              id="stop-id-field"
                              type="text"
                              readOnly={mode === 'edit'}
                              placeholder={
                                mode === 'create'
                                  ? 'STP_ESPLANADE (auto-generated if blank)'
                                  : undefined
                              }
                              {...register('stopId')}
                              className={`w-full h-11 px-3 rounded-lg border text-[13px] font-mono transition-colors focus:outline-none ${
                                mode === 'edit'
                                  ? 'border-[#E5E2DC] bg-[#F5F3EF] text-[#44474E] cursor-not-allowed'
                                  : 'border-[#E5E2DC] bg-white text-[#000D21] uppercase focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15'
                              }`}
                            />
                            {(errors.stopId?.message || fieldErrors.stop_id) && (
                              <p className="text-[12px] text-[#BA1A1A]">
                                {errors.stopId?.message || fieldErrors.stop_id}
                              </p>
                            )}
                          </div>

                          {/* Stop Name */}
                          <div className="space-y-1.5">
                            <label
                              htmlFor="stop-name-field"
                              className="block text-[13px] font-medium text-[#000D21]"
                            >
                              Stop Name <span className="text-[#BA1A1A]">*</span>
                            </label>
                            <input
                              id="stop-name-field"
                              type="text"
                              placeholder="e.g. Esplanade Bus Terminus"
                              {...register('stopName')}
                              aria-invalid={Boolean(errors.stopName || fieldErrors.stop_name)}
                              className={`w-full h-11 px-3 rounded-lg border bg-white text-[13px] font-medium text-[#000D21] transition-all focus:outline-none ${
                                errors.stopName || fieldErrors.stop_name
                                  ? 'border-[#BA1A1A] focus:ring-2 focus:ring-[#BA1A1A]/15'
                                  : 'border-[#E5E2DC] focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15'
                              }`}
                            />
                            {(errors.stopName?.message || fieldErrors.stop_name) && (
                              <p className="text-[12px] text-[#BA1A1A]">
                                {errors.stopName?.message || fieldErrors.stop_name}
                              </p>
                            )}
                          </div>

                          {/* Locality & District */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <label
                                htmlFor="locality-field"
                                className="block text-[13px] font-medium text-[#000D21]"
                              >
                                Locality <span className="text-[#BA1A1A]">*</span>
                              </label>
                              <input
                                id="locality-field"
                                type="text"
                                placeholder="e.g. Dharmatala"
                                {...register('locality')}
                                aria-invalid={Boolean(errors.locality || fieldErrors.locality)}
                                className={`w-full h-11 px-3 rounded-lg border bg-white text-[13px] text-[#000D21] transition-all focus:outline-none ${
                                  errors.locality || fieldErrors.locality
                                    ? 'border-[#BA1A1A] focus:ring-2 focus:ring-[#BA1A1A]/15'
                                    : 'border-[#E5E2DC] focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15'
                                }`}
                              />
                              {(errors.locality?.message || fieldErrors.locality) && (
                                <p className="text-[12px] text-[#BA1A1A]">
                                  {errors.locality?.message || fieldErrors.locality}
                                </p>
                              )}
                            </div>

                            <div className="space-y-1.5">
                              <label
                                htmlFor="district-field"
                                className="block text-[13px] font-medium text-[#000D21]"
                              >
                                District <span className="text-[#BA1A1A]">*</span>
                              </label>
                              <input
                                id="district-field"
                                type="text"
                                placeholder="e.g. Kolkata"
                                {...register('district')}
                                aria-invalid={Boolean(errors.district || fieldErrors.district)}
                                className={`w-full h-11 px-3 rounded-lg border bg-white text-[13px] text-[#000D21] transition-all focus:outline-none ${
                                  errors.district || fieldErrors.district
                                    ? 'border-[#BA1A1A] focus:ring-2 focus:ring-[#BA1A1A]/15'
                                    : 'border-[#E5E2DC] focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15'
                                }`}
                              />
                              {(errors.district?.message || fieldErrors.district) && (
                                <p className="text-[12px] text-[#BA1A1A]">
                                  {errors.district?.message || fieldErrors.district}
                                </p>
                              )}
                            </div>
                          </div>

                          {/* State */}
                          <div className="space-y-1.5">
                            <label
                              htmlFor="state-field"
                              className="block text-[13px] font-medium text-[#000D21]"
                            >
                              State
                            </label>
                            <input
                              id="state-field"
                              type="text"
                              {...register('stateName')}
                              className="w-full h-11 px-3 rounded-lg border border-[#E5E2DC] bg-white text-[13px] text-[#000D21] transition-all focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15 focus:outline-none"
                            />
                            {errors.stateName?.message && (
                              <p className="text-[12px] text-[#BA1A1A]">
                                {errors.stateName.message}
                              </p>
                            )}
                          </div>

                          {/* Latitude & Longitude */}
                          <div className="space-y-1.5">
                            <div className="grid grid-cols-2 gap-4">
                              <div className="space-y-1.5">
                                <label
                                  htmlFor="latitude-field"
                                  className="block text-[13px] font-medium text-[#000D21]"
                                >
                                  Latitude <span className="text-[#BA1A1A]">*</span>
                                </label>
                                <input
                                  id="latitude-field"
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="22.5649"
                                  {...register('latitude')}
                                  aria-invalid={Boolean(
                                    errors.latitude || fieldErrors.latitude,
                                  )}
                                  className={`w-full h-11 px-3 rounded-lg border bg-white text-[13px] font-mono tabular-nums text-[#000D21] transition-all focus:outline-none ${
                                    errors.latitude || fieldErrors.latitude
                                      ? 'border-[#BA1A1A] focus:ring-2 focus:ring-[#BA1A1A]/15'
                                      : 'border-[#E5E2DC] focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15'
                                  }`}
                                />
                                {(errors.latitude?.message || fieldErrors.latitude) && (
                                  <p className="text-[12px] text-[#BA1A1A]">
                                    {errors.latitude?.message || fieldErrors.latitude}
                                  </p>
                                )}
                              </div>

                              <div className="space-y-1.5">
                                <label
                                  htmlFor="longitude-field"
                                  className="block text-[13px] font-medium text-[#000D21]"
                                >
                                  Longitude <span className="text-[#BA1A1A]">*</span>
                                </label>
                                <input
                                  id="longitude-field"
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="88.3522"
                                  {...register('longitude')}
                                  aria-invalid={Boolean(
                                    errors.longitude || fieldErrors.longitude,
                                  )}
                                  className={`w-full h-11 px-3 rounded-lg border bg-white text-[13px] font-mono tabular-nums text-[#000D21] transition-all focus:outline-none ${
                                    errors.longitude || fieldErrors.longitude
                                      ? 'border-[#BA1A1A] focus:ring-2 focus:ring-[#BA1A1A]/15'
                                      : 'border-[#E5E2DC] focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15'
                                  }`}
                                />
                                {(errors.longitude?.message || fieldErrors.longitude) && (
                                  <p className="text-[12px] text-[#BA1A1A]">
                                    {errors.longitude?.message || fieldErrors.longitude}
                                  </p>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Right Section: Lazy-Loaded Location Preview */}
                        <Suspense
                          fallback={
                            <div className="lg:col-span-5 flex flex-col gap-3">
                              <div className="h-4 w-32 bg-[#F5F3EF] rounded animate-pulse" />
                              <div className="flex-1 min-h-[260px] rounded-xl border border-[#E5E2DC] bg-[#F5F3EF] animate-pulse" />
                            </div>
                          }
                        >
                          <LazyStopLocationPreview
                            stopName={watchedStopName ?? ''}
                            latitude={watchedLat ?? ''}
                            longitude={watchedLng ?? ''}
                          />
                        </Suspense>
                      </div>

                      <CustomFieldsSection
                        resourceType="bus_stops"
                        values={customFields}
                        fieldErrors={fieldErrors}
                        onChange={(next) => {
                          setCustomFields(next)
                          setCustomDirty(true)
                        }}
                      />
                    </motion.form>
                  ) : (
                    <motion.div
                      key="tab-relations"
                      initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                      transition={{ duration: 0.16, ease: ADMIN_STANDARD_EASE }}
                      className="space-y-6"
                    >
                      {relationFeedback && (
                        <div
                          className={`rounded-xl px-4 py-3 border flex items-center gap-2 text-[13px] font-medium ${
                            relationFeedback.type === 'ok'
                              ? 'border-[#00522C]/25 bg-[#00522C]/5 text-[#00522C]'
                              : 'border-[#BA1A1A]/30 bg-[#FFDAD6] text-[#93000A]'
                          }`}
                        >
                          {relationFeedback.type === 'ok' ? (
                            <Check className="w-4 h-4 shrink-0" />
                          ) : (
                            <AlertCircle className="w-4 h-4 shrink-0" />
                          )}
                          <span>{relationFeedback.text}</span>
                        </div>
                      )}

                      {/* Section A: Mapped Cities */}
                      <section aria-labelledby="mapped-cities-heading" className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-baseline gap-2">
                            <h3
                              id="mapped-cities-heading"
                              className="text-[12px] font-semibold uppercase tracking-wider text-[#44474E]"
                            >
                              Mapped Cities
                            </h3>
                            <span className="text-[12px] font-medium text-[#44474E] tabular-nums">
                              {mappedCities.length}{' '}
                              {mappedCities.length === 1 ? 'city' : 'cities'}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <select
                              aria-label="Select city to map"
                              value={selectedCityToAdd}
                              onChange={(e) => setSelectedCityToAdd(e.target.value)}
                              className="h-9 pl-3 pr-8 rounded-lg border border-[#E5E2DC] bg-white text-[13px] text-[#000D21] focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none cursor-pointer"
                            >
                              <option value="">Map another city…</option>
                              {unmappedCityOptions.map((c) => (
                                <option key={String(c.city_id)} value={String(c.city_id)}>
                                  {String(c.city_name)}
                                  {c.district ? ` (${String(c.district)})` : ''}
                                </option>
                              ))}
                            </select>
                            <motion.button
                              type="button"
                              whileTap={{ scale: ADMIN_TAP_SCALE }}
                              disabled={!selectedCityToAdd || mappingBusy}
                              onClick={() => void handleAddCityMapping()}
                              className="h-9 px-3 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] hover:bg-[#FBF9F5] disabled:opacity-45 inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              {mappingBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Plus className="w-3.5 h-3.5" />
                              )}
                              <span>Add</span>
                            </motion.button>
                          </div>
                        </div>

                        {/* Inline Owner Password Prompt to Unlink a City */}
                        <AnimatePresence>
                          {unlinkTarget && (
                            <motion.form
                              initial={prefersReduced ? false : { opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -4 }}
                              onSubmit={handleConfirmUnlinkCity}
                              className="rounded-xl border border-[#BA1A1A]/25 bg-[#BA1A1A]/5 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="flex items-start gap-2 text-[12px] text-[#000D21]">
                                <ShieldAlert className="w-4 h-4 text-[#BA1A1A] shrink-0 mt-0.5" />
                                <div>
                                  <span className="font-semibold">
                                    Detach &ldquo;{unlinkTarget.cityName}&rdquo; mapping?
                                  </span>{' '}
                                  <span className="text-[#44474E]">
                                    Confirm Owner password. City master record stays intact.
                                  </span>
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <div className="relative">
                                  <input
                                    type={showUnlinkPw ? 'text' : 'password'}
                                    required
                                    value={unlinkPassword}
                                    onChange={(e) => setUnlinkPassword(e.target.value)}
                                    placeholder="Owner password…"
                                    aria-label="Owner password to detach city mapping"
                                    className="h-8 w-44 rounded-lg border border-[#E5E2DC] bg-white pl-2.5 pr-8 text-[12px] focus:border-[#0B2341] focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowUnlinkPw((v) => !v)}
                                    aria-label={showUnlinkPw ? 'Hide password' : 'Show password'}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#44474E] cursor-pointer"
                                  >
                                    {showUnlinkPw ? (
                                      <EyeOff className="w-3.5 h-3.5" />
                                    ) : (
                                      <Eye className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                                <button
                                  type="submit"
                                  disabled={!unlinkPassword || unlinkBusy}
                                  className="h-8 px-3 rounded-lg bg-[#BA1A1A] text-white text-[12px] font-semibold disabled:opacity-50 cursor-pointer"
                                >
                                  {unlinkBusy ? 'Detaching…' : 'Detach'}
                                </button>
                                <button
                                  type="button"
                                  disabled={unlinkBusy}
                                  onClick={() => {
                                    setUnlinkTarget(null)
                                    setUnlinkPassword('')
                                  }}
                                  className="h-8 px-2.5 rounded-lg border border-[#E5E2DC] bg-white text-[12px] font-medium text-[#44474E] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            </motion.form>
                          )}
                        </AnimatePresence>

                        {mappedCities.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-[#E5E2DC] bg-[#FBF9F5] px-4 py-6 text-center text-[13px] text-[#44474E]">
                            No cities are mapped to this stop yet. Use the selector above to map a city.
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {mappedCities.map((c) => {
                              const cid = String(c.city_id ?? '')
                              const cname = String(c.city_name ?? cid)
                              const cdistrict = String(c.district ?? 'West Bengal')
                              return (
                                <div
                                  key={cid}
                                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[#E5E2DC] bg-[#FBF9F5]/70"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-8 h-8 rounded-lg bg-white border border-[#E5E2DC] text-[#0B2341] flex items-center justify-center shrink-0">
                                      <Building2 className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-[13px] font-semibold text-[#000D21] truncate">
                                        {cname}
                                      </p>
                                      <p className="text-[11px] text-[#44474E] truncate">
                                        {cdistrict} · <span className="font-mono">{cid}</span>
                                      </p>
                                    </div>
                                  </div>
                                  {isOwner ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setUnlinkTarget({ cityId: cid, cityName: cname })
                                        setUnlinkPassword('')
                                        setRelationFeedback(null)
                                      }}
                                      aria-label={`Remove ${cname} mapping`}
                                      title={`Detach ${cname} mapping (Owner reauth)`}
                                      className="w-7 h-7 rounded-md text-[#44474E] hover:text-[#BA1A1A] hover:bg-[#BA1A1A]/10 flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  ) : (
                                    <span
                                      title="Owner permission required to detach city mappings"
                                      className="text-[11px] text-[#44474E]/70 px-1.5"
                                    >
                                      Mapped
                                    </span>
                                  )}
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </section>

                      {/* Section B: Affected Routes */}
                      <section aria-labelledby="affected-routes-heading" className="space-y-3">
                        <div className="flex items-baseline justify-between gap-2">
                          <div className="flex items-baseline gap-2">
                            <h3
                              id="affected-routes-heading"
                              className="text-[12px] font-semibold uppercase tracking-wider text-[#44474E]"
                            >
                              Affected Routes
                            </h3>
                            <span className="text-[12px] font-medium text-[#44474E] tabular-nums">
                              {affectedRoutes.length}{' '}
                              {affectedRoutes.length === 1 ? 'route' : 'routes'}
                            </span>
                          </div>
                          <span className="text-[12px] text-[#44474E]">
                            Read-only dependency view
                          </span>
                        </div>

                        {affectedRoutes.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-[#E5E2DC] bg-[#FBF9F5] px-4 py-6 text-center text-[13px] text-[#44474E]">
                            No bus routes currently originate, terminate, or stop at this location.
                          </div>
                        ) : (
                          <div className="border border-[#E5E2DC] rounded-xl overflow-hidden bg-white">
                            <div className="overflow-x-auto">
                              <table className="w-full text-left border-collapse">
                                <thead>
                                  <tr className="bg-[#FBF9F5] border-b border-[#E5E2DC] text-[11px] font-semibold uppercase tracking-wider text-[#44474E]">
                                    <th className="px-3.5 py-2.5 whitespace-nowrap">
                                      Route Code
                                    </th>
                                    <th className="px-3.5 py-2.5 whitespace-nowrap">
                                      Route ID
                                    </th>
                                    <th className="px-3.5 py-2.5 whitespace-nowrap">
                                      Direction
                                    </th>
                                    <th className="px-3.5 py-2.5 whitespace-nowrap">
                                      Category
                                    </th>
                                    <th className="px-3.5 py-2.5 text-right whitespace-nowrap">
                                      Action
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#E5E2DC]/80 text-[13px]">
                                  {affectedRoutes.map((r) => {
                                    const rid = String(r.route_id ?? '')
                                    return (
                                      <tr
                                        key={rid}
                                        className="hover:bg-[#FBF9F5]/80 transition-colors duration-150"
                                      >
                                        <td className="px-3.5 py-2.5 font-semibold text-[#000D21] whitespace-nowrap">
                                          <span className="inline-flex items-center gap-1.5">
                                            <RouteIcon className="w-3.5 h-3.5 text-[#0B2341]/70" />
                                            <span>
                                              {String(r.public_route_number ?? rid)}
                                            </span>
                                          </span>
                                        </td>
                                        <td className="px-3.5 py-2.5 font-mono text-[12px] text-[#44474E] whitespace-nowrap">
                                          {rid}
                                        </td>
                                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                                          <RouteDirectionBadge direction={r.direction} />
                                        </td>
                                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                                          <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-[#E5E2DC] bg-white text-[12px] font-medium text-[#44474E]">
                                            {String(r.service_category ?? '—')}
                                          </span>
                                        </td>
                                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                                          <Link
                                            to={`/admin/routes/${encodeURIComponent(rid)}`}
                                            onClick={onClose}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[12px] font-medium text-[#0B2341] hover:bg-[#F5F3EF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                                          >
                                            <span>View Route</span>
                                            <ExternalLink className="w-3.5 h-3.5" />
                                          </Link>
                                        </td>
                                      </tr>
                                    )
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </section>
                    </motion.div>
                  )}
                </AnimatePresence>
              )}
            </div>

            {/* Sticky Modal Footer */}
            <footer className="sticky bottom-0 z-10 px-6 py-3.5 border-t border-[#E5E2DC] bg-white flex items-center justify-between gap-3 shrink-0">
              <div className="text-[12px] text-[#44474E] hidden sm:block">
                {activeTab === 'relations' && hasUnsavedChanges
                  ? 'Unsaved edits on Stop Details & Location will be saved when you click Save Stop.'
                  : mode === 'edit' && activeTab === 'details'
                    ? 'Coordinates and location updates sync immediately with route lookup.'
                    : ''}
              </div>
              <div className="flex items-center gap-2.5 ml-auto">
                <motion.button
                  type="button"
                  whileTap={{ scale: ADMIN_TAP_SCALE }}
                  disabled={isSubmitting}
                  onClick={() => attemptClose()}
                  className="h-9 px-4 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] hover:bg-[#FBF9F5] disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                >
                  Cancel
                </motion.button>
                <motion.button
                  type="button"
                  onClick={() => void handleSubmit(onSubmit, onValidationError)()}
                  whileTap={{ scale: ADMIN_TAP_SCALE }}
                  disabled={isSubmitting || (mode === 'edit' && loadingDetail)}
                  className="h-9 px-4 rounded-lg bg-[#0B2341] text-white text-[13px] font-medium hover:bg-[#0D284B] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] focus-visible:ring-offset-1"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  <span>
                    {isSubmitting
                      ? 'Saving…'
                      : mode === 'create'
                        ? 'Create Stop'
                        : 'Save Stop'}
                  </span>
                </motion.button>
              </div>
            </footer>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
