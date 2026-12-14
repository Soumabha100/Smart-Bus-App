import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  Copy,
  Eye,
  EyeOff,
  Link2,
  Loader2,
  Search,
  ShieldAlert,
  Unlink,
  X,
} from 'lucide-react'
import { adminApi, AdminApiError } from '../api/adminApi'
import { useAdminAuth } from '../auth/adminAuthHook'
import { CustomFieldsSection } from './CustomFieldsSection'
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

const cityFormSchema = z.object({
  cityId: z
    .string()
    .trim()
    .max(64, 'City ID cannot exceed 64 characters.')
    .refine(
      (val) => val === '' || /^[A-Za-z0-9_-]{2,64}$/.test(val),
      'Use 2–64 letters, numbers, underscores, or hyphens.',
    ),
  cityName: z
    .string()
    .trim()
    .min(1, 'City name is required.')
    .max(120, 'City name cannot exceed 120 characters.'),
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
})

type CityFormValues = z.infer<typeof cityFormSchema>

export interface CityConflictInfo {
  message: string
  rev?: number
  state?: Record<string, unknown>
}

interface CityFormModalProps {
  open: boolean
  mode: 'create' | 'edit'
  cityKey: string | null
  initialTab?: 'details' | 'mappings'
  reloadNonce?: number
  onClose: () => void
  onSaved: (info: { mode: 'create' | 'edit'; cityName: string; cityId: string }) => void
  onConflict: (conflict: CityConflictInfo) => void
}

function shortenStopId(id: string): string {
  if (!id || id.length <= 18) return id
  return `${id.slice(0, 10)}…${id.slice(-4)}`
}

export function CityFormModal({
  open,
  mode,
  cityKey,
  initialTab = 'details',
  reloadNonce = 0,
  onClose,
  onSaved,
  onConflict,
}: CityFormModalProps) {
  const { user } = useAdminAuth()
  const queryClient = useQueryClient()
  const prefersReduced = useReducedMotion()
  const modalRef = useRef<HTMLDivElement | null>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)

  const [activeTab, setActiveTab] = useState<'details' | 'mappings'>(initialTab)
  const [customFields, setCustomFields] = useState<Record<string, unknown>>({})
  const [customDirty, setCustomDirty] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [copiedId, setCopiedId] = useState(false)

  // Stop Mappings tab state
  const [stopSearchDraft, setStopSearchDraft] = useState('')
  const [debouncedStopQuery, setDebouncedStopQuery] = useState('')
  const stopSearchDebounceRef = useRef<number | null>(null)

  const [linkingStopId, setLinkingStopId] = useState<string | null>(null)
  const [reviewCrossDistrictStop, setReviewCrossDistrictStop] = useState<{
    stopId: string
    stopName: string
    stopDistrict: string
  } | null>(null)
  const [unlinkTarget, setUnlinkTarget] = useState<{
    stopId: string
    stopName: string
  } | null>(null)
  const [unlinkPassword, setUnlinkPassword] = useState('')
  const [showUnlinkPw, setShowUnlinkPw] = useState(false)
  const [unlinkBusy, setUnlinkBusy] = useState(false)
  const [mappingFeedback, setMappingFeedback] = useState<{
    type: 'ok' | 'err'
    text: string
  } | null>(null)

  useEffect(() => {
    return () => {
      if (stopSearchDebounceRef.current !== null) {
        window.clearTimeout(stopSearchDebounceRef.current)
      }
    }
  }, [])

  const {
    data: detail,
    isLoading: loadingDetail,
    isError: detailError,
    error: detailErrObj,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: ['admin-city-detail', cityKey, reloadNonce],
    queryFn: () => adminApi.getRecord('bus_cities', cityKey!),
    enabled: open && mode === 'edit' && Boolean(cityKey),
  })

  const {
    data: stopSearchData,
    isLoading: loadingStopSearch,
    isFetching: fetchingStopSearch,
  } = useQuery({
    queryKey: ['admin-city-stop-search', debouncedStopQuery],
    queryFn: () =>
      adminApi.listResource('bus_stops', {
        q: debouncedStopQuery,
        sortBy: 'stop_name',
        sortDir: 'asc',
        size: 30,
      }),
    enabled: open && mode === 'edit' && activeTab === 'mappings',
    placeholderData: keepPreviousData,
  })

  const openSessionKey = open ? `${mode}:${cityKey ?? 'new'}:${initialTab}` : ''
  const [prevOpenSessionKey, setPrevOpenSessionKey] = useState(openSessionKey)
  if (openSessionKey !== prevOpenSessionKey) {
    setPrevOpenSessionKey(openSessionKey)
    if (open) {
      setActiveTab(mode === 'create' ? 'details' : initialTab)
      setConfirmDiscard(false)
      setServerError(null)
      setFieldErrors({})
      setStopSearchDraft('')
      setDebouncedStopQuery('')
      setReviewCrossDistrictStop(null)
      setUnlinkTarget(null)
      setUnlinkPassword('')
      setMappingFeedback(null)
    }
  }

  const syncedFormValues = useMemo<CityFormValues>(() => {
    if (mode === 'create' || !detail) {
      return {
        cityId: '',
        cityName: '',
        district: '',
        stateName: 'West Bengal',
      }
    }
    const d = detail.data
    return {
      cityId: String(d.city_id ?? cityKey ?? ''),
      cityName: String(d.city_name ?? ''),
      district: String(d.district ?? ''),
      stateName: String(d.state ?? 'West Bengal'),
    }
  }, [mode, detail, cityKey])

  const syncKey = open
    ? `${mode}:${cityKey ?? 'new'}:${detail?.revision ?? 0}:${reloadNonce}`
    : ''

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<CityFormValues>({
    resolver: zodResolver(cityFormSchema),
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
  const watchedCityName = watch('cityName')
  const watchedDistrict = watch('district')

  const hasUnsavedChanges = isDirty || customDirty

  const attemptClose = useCallback(() => {
    if (isSubmitting || Boolean(linkingStopId) || unlinkBusy) return
    if (hasUnsavedChanges && !confirmDiscard) {
      setConfirmDiscard(true)
      return
    }
    setConfirmDiscard(false)
    onClose()
  }, [isSubmitting, linkingStopId, unlinkBusy, hasUnsavedChanges, confirmDiscard, onClose])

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

  const linkedStops = useMemo(
    () => detail?.relationships?.stops ?? [],
    [detail?.relationships?.stops],
  )
  const linkedStopIds = useMemo(
    () => new Set(linkedStops.map((s) => String(s.stop_id ?? ''))),
    [linkedStops],
  )

  const handleStopSearchChange = (value: string) => {
    setStopSearchDraft(value)
    if (stopSearchDebounceRef.current !== null) {
      window.clearTimeout(stopSearchDebounceRef.current)
    }
    stopSearchDebounceRef.current = window.setTimeout(() => {
      setDebouncedStopQuery(value)
    }, 200)
  }

  const handleCopyId = async () => {
    if (mode !== 'edit' || !cityKey) return
    if (await copyToClipboard(cityKey)) {
      setCopiedId(true)
      window.setTimeout(() => setCopiedId(false), 1400)
    }
  }

  const onSubmit = async (values: CityFormValues) => {
    setServerError(null)
    setFieldErrors({})

    const payload = {
      ...(mode === 'create'
        ? { city_id: values.cityId.trim().toUpperCase() || undefined }
        : {}),
      city_name: values.cityName.trim(),
      district: values.district.trim(),
      state: values.stateName.trim() || 'West Bengal',
      customFields,
    }

    try {
      if (mode === 'create') {
        const created = await adminApi.createRecord('bus_cities', payload)
        onSaved({
          mode: 'create',
          cityName: values.cityName.trim(),
          cityId: String(created.key || values.cityId.trim().toUpperCase()),
        })
      } else if (cityKey && detail) {
        await adminApi.updateRecord('bus_cities', cityKey, detail.revision, payload)
        onSaved({
          mode: 'edit',
          cityName: values.cityName.trim(),
          cityId: cityKey,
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
        setServerError(error instanceof Error ? error.message : 'Failed to save city.')
        setActiveTab('details')
      }
    }
  }

  const onValidationError = () => {
    setActiveTab('details')
  }

  const refreshMappingsCaches = async () => {
    await refetchDetail()
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-cities'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-cities-scan'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-stops'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-stops-scan'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] }),
    ])
  }

  const handleLinkStop = async (stopId: string, stopName: string) => {
    if (!cityKey || linkingStopId || linkedStopIds.has(stopId)) return
    setLinkingStopId(stopId)
    setMappingFeedback(null)
    setReviewCrossDistrictStop(null)
    try {
      await adminApi.createRecord('bus_stop_cities', {
        stop_id: stopId,
        city_id: cityKey,
      })
      await refreshMappingsCaches()
      setMappingFeedback({
        type: 'ok',
        text: `Linked "${stopName}" to ${watchedCityName || cityKey}.`,
      })
    } catch (err) {
      setMappingFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to link stop to city.',
      })
    } finally {
      setLinkingStopId(null)
    }
  }

  const handleConfirmUnlinkStop = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!cityKey || !unlinkTarget || !unlinkPassword || unlinkBusy) return
    setUnlinkBusy(true)
    setMappingFeedback(null)
    const compositeKey = encodeStopCityKey(unlinkTarget.stopId, cityKey)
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
      const removedName = unlinkTarget.stopName
      setUnlinkTarget(null)
      setUnlinkPassword('')
      await refreshMappingsCaches()
      setMappingFeedback({
        type: 'ok',
        text: `Unlinked "${removedName}" from ${watchedCityName || cityKey}. Physical stop record preserved.`,
      })
    } catch (err) {
      setMappingFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to unlink stop. Verify owner password.',
      })
    } finally {
      setUnlinkBusy(false)
    }
  }

  if (typeof document === 'undefined') return null

  const activeCityName =
    mode === 'create'
      ? 'Add Canonical City'
      : (watchedCityName?.trim() || String(detail?.data.city_name ?? '') || 'Edit City')
  const activeDistrict = (watchedDistrict || String(detail?.data.district ?? '')).trim()
  const isOwner = user?.role === 'OWNER'
  const linkedStopPreviewNames = linkedStops
    .slice(0, 4)
    .map((s) => String(s.stop_name ?? s.stop_id))
    .join(' · ')

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-labelledby="city-modal-title"
        >
          {/* Subtle Navy Backdrop with 4px blur (200ms) */}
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
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2
                        id="city-modal-title"
                        className="text-[18px] font-bold text-[#000D21] leading-tight"
                      >
                        {mode === 'create' ? 'Add City' : 'Edit City'}
                      </h2>
                      {mode === 'edit' && (
                        <>
                          <span className="text-[#44474E]/50">·</span>
                          <span className="text-[16px] font-semibold text-[#0B2341] truncate max-w-[280px]">
                            {activeCityName}
                          </span>
                          {activeDistrict && (
                            <span className="text-[12px] text-[#44474E] hidden sm:inline">
                              · {activeDistrict}
                            </span>
                          )}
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

                    {mode === 'edit' && cityKey ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="font-mono text-[12px] text-[#44474E] bg-[#F5F3EF] px-2 py-0.5 rounded border border-[#E5E2DC]">
                          {cityKey}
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
                        Keep canonical cities distinct from administrative districts.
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

              {/* Animated Modal Navigation Tabs */}
              <nav aria-label="City editor sections" className="flex items-center gap-6">
                <button
                  type="button"
                  onClick={() => setActiveTab('details')}
                  className={`relative py-2.5 text-[13px] transition-colors cursor-pointer focus-visible:outline-none ${
                    activeTab === 'details'
                      ? 'font-semibold text-[#0B2341]'
                      : 'font-medium text-[#44474E] hover:text-[#000D21]'
                  }`}
                >
                  <span>City Details</span>
                  {activeTab === 'details' && (
                    <motion.span
                      layoutId="city-editor-tab-underline"
                      transition={prefersReduced ? { duration: 0 } : ADMIN_DRAWER_SPRING}
                      className="absolute inset-x-0 bottom-0 h-0.5 bg-[#0B2341] rounded-full"
                    />
                  )}
                </button>

                {mode === 'edit' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('mappings')}
                    className={`relative py-2.5 text-[13px] inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none ${
                      activeTab === 'mappings'
                        ? 'font-semibold text-[#0B2341]'
                        : 'font-medium text-[#44474E] hover:text-[#000D21]'
                    }`}
                  >
                    <span>Stop Mappings</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${
                        activeTab === 'mappings'
                          ? 'bg-[#0B2341]/10 text-[#0B2341]'
                          : 'bg-[#F5F3EF] text-[#000D21]'
                      }`}
                    >
                      {linkedStops.length}
                    </span>
                    {activeTab === 'mappings' && (
                      <motion.span
                        layoutId="city-editor-tab-underline"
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
                      You have unsaved city detail edits. Discard changes and close?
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
                <div className="space-y-4 py-2" aria-busy="true" aria-label="Loading city details">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="space-y-1.5 animate-pulse">
                        <div className="h-3.5 w-24 bg-[#F5F3EF] rounded" />
                        <div className="h-11 w-full bg-[#F5F3EF] rounded-lg" />
                      </div>
                    ))}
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
                        : 'Failed to load city record.'}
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
                      key="tab-city-details"
                      id="city-details-form"
                      onSubmit={handleSubmit(onSubmit, onValidationError)}
                      initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                      transition={{ duration: 0.16, ease: ADMIN_STANDARD_EASE }}
                      className="space-y-6"
                    >
                      {serverError && (
                        <div className="rounded-xl bg-[#FFDAD6] border border-[#BA1A1A]/30 px-4 py-3 flex items-start gap-2.5 text-[13px] font-medium text-[#93000A]">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>{serverError}</span>
                        </div>
                      )}

                      {/* Two-Column City Fields */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label
                            htmlFor="city-id-field"
                            className="block text-[13px] font-medium text-[#000D21]"
                          >
                            City ID{' '}
                            {mode === 'create' && (
                              <span className="text-[#44474E] font-normal">(optional)</span>
                            )}
                          </label>
                          <input
                            id="city-id-field"
                            type="text"
                            readOnly={mode === 'edit'}
                            placeholder={
                              mode === 'create'
                                ? 'CITY_KOLKATA (auto-generated if blank)'
                                : undefined
                            }
                            {...register('cityId')}
                            className={`w-full h-11 px-3 rounded-lg border text-[13px] font-mono transition-colors focus:outline-none ${
                              mode === 'edit'
                                ? 'border-[#E5E2DC] bg-[#F5F3EF] text-[#44474E] cursor-not-allowed'
                                : 'border-[#E5E2DC] bg-white text-[#000D21] uppercase focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15'
                            }`}
                          />
                          {(errors.cityId?.message || fieldErrors.city_id) && (
                            <p className="text-[12px] text-[#BA1A1A]">
                              {errors.cityId?.message || fieldErrors.city_id}
                            </p>
                          )}
                        </div>

                        <div className="space-y-1.5">
                          <label
                            htmlFor="city-name-field"
                            className="block text-[13px] font-medium text-[#000D21]"
                          >
                            City Name <span className="text-[#BA1A1A]">*</span>
                          </label>
                          <input
                            id="city-name-field"
                            type="text"
                            placeholder="e.g. Asansol"
                            {...register('cityName')}
                            aria-invalid={Boolean(errors.cityName || fieldErrors.city_name)}
                            className={`w-full h-11 px-3 rounded-lg border bg-white text-[13px] font-medium text-[#000D21] transition-all focus:outline-none ${
                              errors.cityName || fieldErrors.city_name
                                ? 'border-[#BA1A1A] focus:ring-2 focus:ring-[#BA1A1A]/15'
                                : 'border-[#E5E2DC] focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15'
                            }`}
                          />
                          {(errors.cityName?.message || fieldErrors.city_name) && (
                            <p className="text-[12px] text-[#BA1A1A]">
                              {errors.cityName?.message || fieldErrors.city_name}
                            </p>
                          )}
                        </div>

                        <div className="space-y-1.5">
                          <label
                            htmlFor="city-district-field"
                            className="block text-[13px] font-medium text-[#000D21]"
                          >
                            District <span className="text-[#BA1A1A]">*</span>
                          </label>
                          <input
                            id="city-district-field"
                            type="text"
                            placeholder="e.g. Paschim Bardhaman"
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

                        <div className="space-y-1.5">
                          <label
                            htmlFor="city-state-field"
                            className="block text-[13px] font-medium text-[#000D21]"
                          >
                            State <span className="text-[#BA1A1A]">*</span>
                          </label>
                          <input
                            id="city-state-field"
                            type="text"
                            {...register('stateName')}
                            aria-invalid={Boolean(errors.stateName || fieldErrors.state)}
                            className={`w-full h-11 px-3 rounded-lg border bg-white text-[13px] text-[#000D21] transition-all focus:outline-none ${
                              errors.stateName || fieldErrors.state
                                ? 'border-[#BA1A1A] focus:ring-2 focus:ring-[#BA1A1A]/15'
                                : 'border-[#E5E2DC] focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15'
                            }`}
                          />
                          {(errors.stateName?.message || fieldErrors.state) && (
                            <p className="text-[12px] text-[#BA1A1A]">
                              {errors.stateName?.message || fieldErrors.state}
                            </p>
                          )}
                        </div>
                      </div>

                      <CustomFieldsSection
                        resourceType="bus_cities"
                        values={customFields}
                        fieldErrors={fieldErrors}
                        onChange={(next) => {
                          setCustomFields(next)
                          setCustomDirty(true)
                        }}
                      />

                      {/* Linked Stops Summary Card */}
                      {mode === 'edit' && (
                        <div className="rounded-xl border border-[#E5E2DC] bg-[#FBF9F5] p-4 flex flex-wrap items-center justify-between gap-4">
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-lg bg-white border border-[#E5E2DC] text-[#0B2341] flex items-center justify-center shrink-0">
                              <Link2 className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-[13px] font-semibold text-[#000D21] tabular-nums">
                                {linkedStops.length} linked bus{' '}
                                {linkedStops.length === 1 ? 'stop' : 'stops'}
                              </p>
                              <p className="text-[12px] text-[#44474E] mt-0.5 truncate max-w-[520px]">
                                {linkedStops.length > 0
                                  ? `${linkedStopPreviewNames}${
                                      linkedStops.length > 4
                                        ? ` · +${linkedStops.length - 4} more`
                                        : ''
                                    }`
                                  : 'No stops are linked to this city yet.'}
                              </p>
                            </div>
                          </div>

                          <motion.button
                            type="button"
                            whileTap={{ scale: ADMIN_TAP_SCALE }}
                            onClick={() => setActiveTab('mappings')}
                            className="h-9 px-3.5 rounded-lg border border-[#0B2341]/25 bg-white text-[#0B2341] text-[13px] font-medium hover:bg-[#0B2341]/5 inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                          >
                            <span>Manage Stop Mappings</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </motion.button>
                        </div>
                      )}
                    </motion.form>
                  ) : (
                    <motion.div
                      key="tab-city-mappings"
                      initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                      transition={{ duration: 0.16, ease: ADMIN_STANDARD_EASE }}
                      className="space-y-6"
                    >
                      <AnimatePresence>
                        {mappingFeedback && (
                          <motion.div
                            initial={prefersReduced ? false : { opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            className={`rounded-xl px-4 py-3 border flex items-center justify-between gap-2 text-[13px] font-medium ${
                              mappingFeedback.type === 'ok'
                                ? 'border-[#00522C]/25 bg-[#00522C]/5 text-[#00522C]'
                                : 'border-[#BA1A1A]/30 bg-[#FFDAD6] text-[#93000A]'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              {mappingFeedback.type === 'ok' ? (
                                <Check className="w-4 h-4 shrink-0" />
                              ) : (
                                <AlertCircle className="w-4 h-4 shrink-0" />
                              )}
                              <span>{mappingFeedback.text}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setMappingFeedback(null)}
                              aria-label="Dismiss feedback"
                              className="opacity-70 hover:opacity-100 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {/* SECTION A: CURRENTLY LINKED STOPS */}
                      <section aria-labelledby="linked-stops-heading" className="space-y-3">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <div className="flex items-baseline gap-2">
                            <h3
                              id="linked-stops-heading"
                              className="text-[12px] font-semibold uppercase tracking-wider text-[#44474E]"
                            >
                              Currently Linked Stops
                            </h3>
                            <span className="text-[12px] font-medium text-[#44474E] tabular-nums">
                              {linkedStops.length}{' '}
                              {linkedStops.length === 1 ? 'stop' : 'stops'}
                            </span>
                          </div>
                          <span className="text-[12px] text-[#44474E]">
                            Unlinking removes the city association only
                          </span>
                        </div>

                        {/* Inline Owner Password Prompt to Unlink Stop */}
                        <AnimatePresence>
                          {unlinkTarget && (
                            <motion.form
                              initial={prefersReduced ? false : { opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -4 }}
                              onSubmit={handleConfirmUnlinkStop}
                              className="rounded-xl border border-[#BA1A1A]/25 bg-[#BA1A1A]/5 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="flex items-start gap-2 text-[12px] text-[#000D21]">
                                <ShieldAlert className="w-4 h-4 text-[#BA1A1A] shrink-0 mt-0.5" />
                                <div>
                                  <span className="font-semibold">
                                    Unlink &ldquo;{unlinkTarget.stopName}&rdquo; from{' '}
                                    {activeCityName}?
                                  </span>{' '}
                                  <span className="text-[#44474E]">
                                    Confirm Owner password. Stop &amp; route records stay intact.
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
                                    aria-label="Owner password to unlink stop"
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
                                  {unlinkBusy ? 'Unlinking…' : 'Confirm'}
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

                        <div className="border border-[#E5E2DC] rounded-xl overflow-hidden bg-white">
                          {linkedStops.length === 0 ? (
                            <div className="px-4 py-8 text-center text-[13px] text-[#44474E]">
                              No stops linked yet. Use the search below to associate bus stops
                              with {activeCityName}.
                            </div>
                          ) : (
                            <div className="overflow-x-auto max-h-[240px] overflow-y-auto admin-table-scroll">
                              <table className="w-full text-left border-collapse">
                                <thead className="sticky top-0 z-10 bg-[#FBF9F5] border-b border-[#E5E2DC]">
                                  <tr className="text-[11px] font-semibold uppercase tracking-wider text-[#44474E]">
                                    <th className="px-3.5 py-2.5 whitespace-nowrap">
                                      Stop Name
                                    </th>
                                    <th className="px-3.5 py-2.5 whitespace-nowrap">
                                      Stop ID
                                    </th>
                                    <th className="px-3.5 py-2.5 whitespace-nowrap">
                                      Locality
                                    </th>
                                    <th className="px-3.5 py-2.5 whitespace-nowrap">
                                      District
                                    </th>
                                    <th className="px-3.5 py-2.5 text-right whitespace-nowrap">
                                      Action
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#E5E2DC]/80 text-[13px]">
                                  <AnimatePresence initial={false}>
                                    {linkedStops.map((s) => {
                                      const sid = String(s.stop_id ?? '')
                                      const sname = String(s.stop_name ?? sid)
                                      const sloc = String(s.locality ?? '—')
                                      const sdist = String(s.district ?? '—')
                                      const isMismatch =
                                        Boolean(activeDistrict) &&
                                        sdist !== '—' &&
                                        sdist.toLowerCase() !== activeDistrict.toLowerCase()
                                      const isSelectedForUnlink = unlinkTarget?.stopId === sid

                                      return (
                                        <motion.tr
                                          key={sid}
                                          layout={!prefersReduced}
                                          initial={
                                            prefersReduced ? false : { opacity: 0, y: 4 }
                                          }
                                          animate={{ opacity: 1, y: 0 }}
                                          exit={
                                            prefersReduced
                                              ? { opacity: 0 }
                                              : { opacity: 0, y: -4 }
                                          }
                                          transition={{
                                            duration: 0.16,
                                            ease: ADMIN_STANDARD_EASE,
                                          }}
                                          className={`hover:bg-[#FBF9F5]/80 transition-colors duration-150 ${
                                            isSelectedForUnlink ? 'bg-[#BA1A1A]/[0.03]' : ''
                                          }`}
                                        >
                                          <td className="px-3.5 py-2.5 font-medium text-[#000D21]">
                                            {sname}
                                          </td>
                                          <td
                                            className="px-3.5 py-2.5 font-mono text-[12px] text-[#44474E] whitespace-nowrap"
                                            title={sid}
                                          >
                                            {shortenStopId(sid)}
                                          </td>
                                          <td className="px-3.5 py-2.5 text-[#44474E] whitespace-nowrap">
                                            {sloc}
                                          </td>
                                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                                            <span
                                              className={
                                                isMismatch
                                                  ? 'text-[#A04100] font-medium'
                                                  : 'text-[#44474E]'
                                              }
                                              title={
                                                isMismatch
                                                  ? `Stop district (${sdist}) differs from city district (${activeDistrict})`
                                                  : undefined
                                              }
                                            >
                                              {sdist}
                                            </span>
                                          </td>
                                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                                            {isOwner ? (
                                              <motion.button
                                                type="button"
                                                whileTap={{ scale: ADMIN_TAP_SCALE }}
                                                onClick={() => {
                                                  setUnlinkTarget({
                                                    stopId: sid,
                                                    stopName: sname,
                                                  })
                                                  setUnlinkPassword('')
                                                  setMappingFeedback(null)
                                                }}
                                                className="h-8 px-2.5 rounded-lg border border-[#BA1A1A]/25 bg-[#BA1A1A]/[0.03] text-[#BA1A1A] text-[12px] font-medium hover:bg-[#BA1A1A]/10 inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#BA1A1A]"
                                              >
                                                <Unlink className="w-3.5 h-3.5" />
                                                <span>Unlink</span>
                                              </motion.button>
                                            ) : (
                                              <span
                                                title="Owner permission required to unlink stops"
                                                className="text-[11px] text-[#44474E]/70 px-2"
                                              >
                                                Owner only
                                              </span>
                                            )}
                                          </td>
                                        </motion.tr>
                                      )
                                    })}
                                  </AnimatePresence>
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      </section>

                      {/* SECTION B: FIND AND LINK STOPS */}
                      <section aria-labelledby="find-stops-heading" className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3
                            id="find-stops-heading"
                            className="text-[12px] font-semibold uppercase tracking-wider text-[#44474E]"
                          >
                            Find &amp; Link Stops
                          </h3>
                          {activeDistrict && (
                            <span className="text-[12px] text-[#44474E]">
                              City district:{' '}
                              <strong className="font-medium text-[#000D21]">
                                {activeDistrict}
                              </strong>
                            </span>
                          )}
                        </div>

                        {/* Cross-district Mapping Integrity Safeguard Prompt */}
                        <AnimatePresence>
                          {reviewCrossDistrictStop && (
                            <motion.div
                              initial={prefersReduced ? false : { opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -4 }}
                              className="rounded-xl border border-[#A04100]/30 bg-[#FFF7F0] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="flex items-start gap-2.5 text-[12px] text-[#341000]">
                                <AlertTriangle className="w-4 h-4 text-[#A04100] shrink-0 mt-0.5" />
                                <div>
                                  <p className="font-semibold">
                                    Cross-district mapping check for &ldquo;
                                    {reviewCrossDistrictStop.stopName}&rdquo;
                                  </p>
                                  <p className="mt-0.5 text-[#44474E]">
                                    This stop belongs to{' '}
                                    <span className="font-semibold text-[#000D21]">
                                      {reviewCrossDistrictStop.stopDistrict}
                                    </span>{' '}
                                    district, while {activeCityName} is in{' '}
                                    <span className="font-semibold text-[#000D21]">
                                      {activeDistrict}
                                    </span>
                                    . Link anyway?
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setReviewCrossDistrictStop(null)}
                                  className="h-8 px-2.5 rounded-lg border border-[#E5E2DC] bg-white text-[12px] font-medium text-[#44474E] cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={Boolean(linkingStopId)}
                                  onClick={() =>
                                    void handleLinkStop(
                                      reviewCrossDistrictStop.stopId,
                                      reviewCrossDistrictStop.stopName,
                                    )
                                  }
                                  className="h-8 px-3 rounded-lg bg-[#A04100] text-white text-[12px] font-semibold hover:bg-[#823300] disabled:opacity-50 cursor-pointer"
                                >
                                  Confirm Cross-District Link
                                </button>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>

                        {/* Search Stops Input */}
                        <div className="relative">
                          <Search
                            className="w-4 h-4 text-[#44474E]/75 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                            strokeWidth={1.75}
                          />
                          <input
                            type="search"
                            value={stopSearchDraft}
                            onChange={(e) => handleStopSearchChange(e.target.value)}
                            placeholder="Search stops by name, locality, district or ID…"
                            aria-label="Search stops by name, locality, district or ID"
                            className="w-full h-11 pl-10 pr-4 rounded-xl border border-[#E5E2DC] bg-[#FBF9F5]/50 text-[13px] text-[#000D21] placeholder:text-[#44474E]/75 focus:bg-white focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15 focus:outline-none transition-colors"
                          />
                        </div>

                        {/* Search Results Table */}
                        <div className="border border-[#E5E2DC] rounded-xl overflow-hidden bg-white">
                          {loadingStopSearch ? (
                            <div className="divide-y divide-[#E5E2DC]/80 p-2" aria-busy="true">
                              {Array.from({ length: 4 }).map((_, idx) => (
                                <div
                                  key={idx}
                                  className="h-11 px-3 flex items-center gap-4 animate-pulse"
                                >
                                  <div className="w-36 h-3.5 bg-[#F5F3EF] rounded" />
                                  <div className="w-24 h-3.5 bg-[#F5F3EF] rounded" />
                                  <div className="ml-auto w-20 h-7 bg-[#F5F3EF] rounded-md" />
                                </div>
                              ))}
                            </div>
                          ) : (stopSearchData?.items ?? []).length === 0 ? (
                            <div className="px-4 py-8 text-center text-[13px] text-[#44474E]">
                              No matching stops found. Try another stop name, locality, or ID.
                            </div>
                          ) : (
                            <div
                              className={`overflow-x-auto max-h-[260px] overflow-y-auto admin-table-scroll transition-opacity duration-150 ${
                                fetchingStopSearch ? 'opacity-70' : 'opacity-100'
                              }`}
                            >
                              <table className="w-full text-left border-collapse">
                                <thead className="sticky top-0 z-10 bg-[#FBF9F5] border-b border-[#E5E2DC]">
                                  <tr className="text-[11px] font-semibold uppercase tracking-wider text-[#44474E]">
                                    <th className="px-3.5 py-2.5 whitespace-nowrap">
                                      Stop Name
                                    </th>
                                    <th className="px-3.5 py-2.5 whitespace-nowrap">
                                      Stop ID
                                    </th>
                                    <th className="px-3.5 py-2.5 whitespace-nowrap">
                                      Locality &amp; District
                                    </th>
                                    <th className="px-3.5 py-2.5 whitespace-nowrap">
                                      Status
                                    </th>
                                    <th className="px-3.5 py-2.5 text-right whitespace-nowrap">
                                      Mapping
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#E5E2DC]/80 text-[13px]">
                                  {(stopSearchData?.items ?? []).map((st) => {
                                    const sid = String(st.stop_id ?? '')
                                    const sname = String(st.stop_name ?? sid)
                                    const sloc = String(st.locality ?? '—')
                                    const sdist = String(st.district ?? '—')
                                    const cityCount = Number(st.city_count ?? 0)
                                    const mappedCityNames = String(st.mapped_city_names ?? '').trim()
                                    const isLinked = linkedStopIds.has(sid)
                                    const isMismatch =
                                      Boolean(activeDistrict) &&
                                      sdist !== '—' &&
                                      sdist.toLowerCase() !== activeDistrict.toLowerCase()
                                    const isBusyThis = linkingStopId === sid

                                    return (
                                      <tr
                                        key={sid}
                                        className="hover:bg-[#FBF9F5]/80 transition-colors duration-150"
                                      >
                                        <td className="px-3.5 py-2.5 font-medium text-[#000D21]">
                                          {sname}
                                        </td>
                                        <td
                                          className="px-3.5 py-2.5 font-mono text-[12px] text-[#44474E] whitespace-nowrap"
                                          title={sid}
                                        >
                                          {shortenStopId(sid)}
                                        </td>
                                        <td className="px-3.5 py-2.5 text-[#44474E]">
                                          {sloc} · {sdist}
                                        </td>
                                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                                          {isLinked ? (
                                            <span className="text-[12px] font-medium text-[#00522C]">
                                              Mapped to {activeCityName}
                                            </span>
                                          ) : isMismatch ? (
                                            <span
                                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#A04100]/25 bg-[#A04100]/5 text-[11px] font-medium text-[#A04100] whitespace-nowrap"
                                              title={`Stop district (${sdist}) differs from city district (${activeDistrict})`}
                                            >
                                              <AlertTriangle className="w-3 h-3 shrink-0" />
                                              <span>Different district</span>
                                            </span>
                                          ) : mappedCityNames ? (
                                            <span
                                              className="text-[12px] text-[#44474E] truncate max-w-[160px] inline-block align-middle"
                                              title={mappedCityNames}
                                            >
                                              {mappedCityNames}
                                            </span>
                                          ) : cityCount > 0 ? (
                                            <span className="text-[12px] text-[#44474E] tabular-nums">
                                              {cityCount}{' '}
                                              {cityCount === 1 ? 'other city' : 'other cities'}
                                            </span>
                                          ) : (
                                            <span className="text-[12px] text-[#A04100]">
                                              Unmapped
                                            </span>
                                          )}
                                        </td>
                                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                                          {isLinked ? (
                                            <button
                                              type="button"
                                              disabled
                                              aria-disabled="true"
                                              className="h-8 px-2.5 rounded-lg border border-[#00522C]/25 bg-[#00522C]/10 text-[#00522C] text-[12px] font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-default"
                                            >
                                              <Check className="w-3.5 h-3.5" />
                                              <span>Linked</span>
                                            </button>
                                          ) : isMismatch ? (
                                            <motion.button
                                              type="button"
                                              whileTap={{ scale: ADMIN_TAP_SCALE }}
                                              disabled={Boolean(linkingStopId)}
                                              onClick={() =>
                                                setReviewCrossDistrictStop({
                                                  stopId: sid,
                                                  stopName: sname,
                                                  stopDistrict: sdist,
                                                })
                                              }
                                              className="h-8 px-2.5 rounded-lg border border-[#A04100]/35 bg-[#A04100]/5 text-[#A04100] text-[12px] font-medium hover:bg-[#A04100]/10 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                                            >
                                              {isBusyThis ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                              ) : (
                                                <Link2 className="w-3.5 h-3.5" />
                                              )}
                                              <span>{isBusyThis ? 'Linking…' : 'Review & Link'}</span>
                                            </motion.button>
                                          ) : (
                                            <motion.button
                                              type="button"
                                              whileTap={{ scale: ADMIN_TAP_SCALE }}
                                              disabled={Boolean(linkingStopId)}
                                              onClick={() => void handleLinkStop(sid, sname)}
                                              className="h-8 px-2.5 rounded-lg border border-[#0B2341]/30 bg-white text-[#0B2341] text-[12px] font-medium hover:bg-[#0B2341]/5 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                                            >
                                              {isBusyThis ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                              ) : (
                                                <Link2 className="w-3.5 h-3.5" />
                                              )}
                                              <span>{isBusyThis ? 'Linking…' : 'Link'}</span>
                                            </motion.button>
                                          )}
                                        </td>
                                      </tr>
                                    )
                                  })}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      </section>
                    </motion.div>
                  )}
                </AnimatePresence>
              )}
            </div>

            {/* Sticky Modal Footer */}
            <footer className="sticky bottom-0 z-10 px-6 py-3.5 border-t border-[#E5E2DC] bg-white flex items-center justify-between gap-3 shrink-0">
              <div className="text-[12px] text-[#44474E] hidden sm:block">
                {activeTab === 'mappings' && hasUnsavedChanges
                  ? 'Unsaved edits on City Details will also be saved when clicking Save City.'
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
                        ? 'Create City'
                        : 'Save City'}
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
