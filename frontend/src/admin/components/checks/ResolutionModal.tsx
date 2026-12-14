import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Eye,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react'
import { AdminApiError } from '../../api/adminApi'
import { useFindingDetail } from '../../hooks/useDataChecks'
import { useResolution } from '../../hooks/useResolution'
import type { FindingDetailResponse, FindingRow, ResolutionOutcomeResponse } from '../../types/admin'
import { copyToClipboard } from '../../utils/copyToClipboard'
import { getFocusableElements } from '../../utils/modalFocus'
import { ChangePreview } from './ChangePreview'
import { ResolutionStepper, type ResolutionStepIndex } from './ResolutionStepper'
import {
  INTEGRITY_BACKDROP_VARIANTS,
  INTEGRITY_MODAL_VARIANTS,
  INTEGRITY_STEP_VARIANTS,
  INTEGRITY_TAP_SCALE,
} from './integrityMotion'
import type { ResolutionDraft } from './resolutionTypes'
import { CityMappingResolver } from './resolvers/CityMappingResolver'
import { CoordinateResolver } from './resolvers/CoordinateResolver'
import { CustomFieldResolver } from './resolvers/CustomFieldResolver'
import { DistrictConflictResolver } from './resolvers/DistrictConflictResolver'
import { DuplicateStopResolver } from './resolvers/DuplicateStopResolver'
import { EndpointResolver } from './resolvers/EndpointResolver'
import { RouteStopsResolver } from './resolvers/RouteStopsResolver'
import { SequenceResolver } from './resolvers/SequenceResolver'
import { ServiceLinkResolver } from './resolvers/ServiceLinkResolver'

interface ResolutionModalProps {
  open: boolean
  mode: 'view' | 'resolve'
  checkId: string | null
  finding: FindingRow | null
  onClose: () => void
  onSwitchToResolve: () => void
  onOutcomeResolved?: (outcome: ResolutionOutcomeResponse) => void
}

function createEmptyDraft(): ResolutionDraft {
  return {
    mode: 'resolve',
    actionType: '',
    reason: '',
    payload: { actionType: '' },
    changes: [],
    affectedRelationships: [],
    validationError: 'Select or enter a resolution action in Step 2.',
    isDirty: false,
  }
}

function formatScalar(val: unknown): string {
  if (val === null || val === undefined || val === '') return '—'
  if (typeof val === 'boolean') return val ? 'true' : 'false'
  if (typeof val === 'number') return String(val)
  if (typeof val === 'object') return JSON.stringify(val)
  return String(val)
}

function ReviewEvidencePanel({ detail }: { detail: FindingDetailResponse }) {
  const entries = Object.entries(detail.primaryRecord ?? {}).filter(
    ([, val]) => typeof val !== 'object' || val === null,
  )
  const relEntries = Object.entries(detail.relationships ?? {}).filter(
    ([k]) => !['availableCities', 'catalogStops', 'operators', 'calendars'].includes(k),
  )

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#FC7728]/30 bg-[#FFF8F2] p-4 space-y-2">
        <div className="text-[12px] font-bold uppercase tracking-wider text-[#A04100]">
          Flagged Reason &amp; Operational Impact
        </div>
        <p className="text-[13.5px] font-semibold text-[#000D21]">{detail.detectedIssue}</p>
        <p className="text-[13px] text-[#44474E] leading-relaxed">{detail.applicationImpact}</p>
        <p className="text-[12.5px] font-medium text-[#0B2341]">
          Recommended action: {detail.recommendedAction}
        </p>
      </div>

      {detail.exceptionDecision && (
        <div className="rounded-xl border border-[#00522C]/25 bg-[#00522C]/6 p-3.5 text-[13px] text-[#00522C]">
          <strong>Current Decision ({detail.exceptionDecision.decisionStatus}):</strong>{' '}
          {detail.exceptionDecision.reason} — recorded by {detail.exceptionDecision.decidedBy}.
        </div>
      )}

      {detail.duplicateA && detail.duplicateB ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {[detail.duplicateA, detail.duplicateB].map((snap, idx) => (
            <div key={snap.stopId} className="rounded-xl border border-[#E5E3DF] bg-[#FBF9F5] p-4 space-y-2">
              <div className="text-[11.5px] font-bold uppercase tracking-wider text-[#0B2341]">
                Candidate Stop {idx === 0 ? 'A' : 'B'}
              </div>
              <div className="text-[15px] font-bold text-[#000D21]">{snap.stopName}</div>
              <div className="grid grid-cols-2 gap-2 text-[12.5px]">
                <div><span className="text-[#44474E]">ID:</span> <span className="font-mono">{snap.stopId}</span></div>
                <div><span className="text-[#44474E]">District:</span> {snap.district || '—'}</div>
                <div><span className="text-[#44474E]">Locality:</span> {snap.locality || '—'}</div>
                <div><span className="text-[#44474E]">Coords:</span> {snap.latitude ?? '—'}, {snap.longitude ?? '—'}</div>
                <div><span className="text-[#44474E]">Cities:</span> {snap.cities.length}</div>
                <div><span className="text-[#44474E]">Routes:</span> {snap.routes.length}</div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#E5E3DF] bg-white">
          <div className="border-b border-[#EFECE7] bg-[#F5F3EF] px-4 py-2 text-[11.5px] font-bold uppercase tracking-wider text-[#000D21]">
            Current Authorised Database Record (Rev {detail.revision})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#EFECE7]">
            <dl className="divide-y divide-[#EFECE7]">
              {entries.slice(0, Math.ceil(entries.length / 2)).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 px-4 py-2.5 text-[12.5px]">
                  <dt className="font-mono text-[#44474E]">{k}</dt>
                  <dd className="font-semibold text-[#000D21] text-right break-all">{formatScalar(v)}</dd>
                </div>
              ))}
            </dl>
            <dl className="divide-y divide-[#EFECE7]">
              {entries.slice(Math.ceil(entries.length / 2)).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 px-4 py-2.5 text-[12.5px]">
                  <dt className="font-mono text-[#44474E]">{k}</dt>
                  <dd className="font-semibold text-[#000D21] text-right break-all">{formatScalar(v)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}

      {relEntries.map(([relName, list]) => (
        <div key={relName} className="rounded-xl border border-[#E5E3DF] bg-[#FBF9F5] p-3.5 space-y-2">
          <div className="text-[11.5px] font-bold uppercase tracking-wider text-[#0B2341]">
            Related {relName} ({list.length})
          </div>
          {list.length === 0 ? (
            <p className="text-[12.5px] text-[#44474E]">No linked records currently stored.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {list.slice(0, 16).map((item, idx) => (
                <span
                  key={idx}
                  className="rounded-md border border-[#E5E3DF] bg-white px-2.5 py-1 text-[12px] font-medium text-[#000D21]"
                >
                  {String(
                    item.stop_name ??
                      item.city_name ??
                      item.public_route_number ??
                      item.stop_id ??
                      item.city_id ??
                      JSON.stringify(item),
                  )}
                </span>
              ))}
              {list.length > 16 && (
                <span className="text-[12px] text-[#44474E] px-2 py-1">+{list.length - 16} more</span>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

function ResolutionModalDialog({
  mode,
  checkId,
  finding,
  onClose,
  onSwitchToResolve,
  onOutcomeResolved,
}: Omit<ResolutionModalProps, 'open'>) {
  const prefersReduced = useReducedMotion()
  const modalRef = useRef<HTMLDivElement | null>(null)
  const openerRef = useRef<HTMLElement | null>(null)

  const [step, setStep] = useState<ResolutionStepIndex>(1)
  const [draft, setDraft] = useState<ResolutionDraft>(createEmptyDraft)
  const [copiedId, setCopiedId] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<ResolutionOutcomeResponse | null>(null)
  const [discardWarn, setDiscardWarn] = useState(false)

  const findingKey = finding?.findingKey ?? null
  const { data: detail, isLoading, isError, error, refetch } = useFindingDetail(checkId, findingKey)
  const { resolveMutation, decisionMutation, revalidateMutation, isPending } = useResolution()

  const attemptClose = useCallback(() => {
    if (isPending) return
    if (mode === 'resolve' && draft.isDirty && !outcome && !discardWarn) {
      setDiscardWarn(true)
      return
    }
    onClose()
  }, [discardWarn, draft.isDirty, isPending, mode, onClose, outcome])

  // Focus initialization, trap, Escape-to-close, and opener focus restoration
  useEffect(() => {
    openerRef.current = document.activeElement as HTMLElement | null
    const timer = window.setTimeout(() => {
      const focusables = getFocusableElements(modalRef.current)
      focusables[0]?.focus()
    }, 30)

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        attemptClose()
        return
      }
      if (e.key === 'Tab') {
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
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('keydown', onKeyDown)
      openerRef.current?.focus()
    }
  }, [attemptClose])

  const handleCopyId = async () => {
    if (!detail?.recordId) return
    if (await copyToClipboard(detail.recordId)) {
      setCopiedId(true)
      window.setTimeout(() => setCopiedId(false), 1400)
    }
  }

  const requireReason =
    draft.decisionStatus === 'VERIFIED_EXCEPTION' || draft.decisionStatus === 'DISTINCT_PAIR'

  const handleConfirmSubmit = async () => {
    if (!checkId || !findingKey || isPending) return
    if (draft.validationError) {
      setSubmitError(draft.validationError)
      return
    }
    if (requireReason && draft.reason.trim().length < 5) {
      setSubmitError('Provide an administrator justification of at least 5 characters.')
      return
    }

    setSubmitError(null)
    try {
      let res: ResolutionOutcomeResponse
      if (draft.mode === 'decision' && draft.decisionStatus) {
        res = await decisionMutation.mutateAsync({
          checkId,
          findingKey,
          payload: {
            decisionStatus: draft.decisionStatus,
            reason: draft.reason.trim() || 'Reviewed by administrator',
          },
        })
      } else {
        res = await resolveMutation.mutateAsync({
          checkId,
          findingKey,
          payload: {
            ...draft.payload,
            reason: draft.reason.trim() || draft.payload.reason,
          },
        })
      }
      setOutcome(res)
      onOutcomeResolved?.(res)
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 409) {
        setSubmitError(
          'Concurrent Update Conflict: Another session modified this record. Reloading the latest evidence now...',
        )
        void refetch()
        return
      }
      setSubmitError(err instanceof Error ? err.message : 'Unable to save resolution.')
    }
  }

  const handleRetryRevalidationOnly = async () => {
    if (!checkId || !findingKey || isPending) return
    setSubmitError(null)
    try {
      const res = await revalidateMutation.mutateAsync({ checkId, findingKey })
      setOutcome(res)
      onOutcomeResolved?.(res)
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Revalidation retry failed.')
    }
  }

  const renderResolverEditor = (loadedDetail: FindingDetailResponse) => {
    const commonProps = { detail: loadedDetail, draft, onChange: setDraft }
    switch (loadedDetail.checkId) {
      case 'routes-without-service':
        return <ServiceLinkResolver {...commonProps} />
      case 'routes-without-stops':
        return <RouteStopsResolver {...commonProps} />
      case 'stops-unmapped-to-city':
        return <CityMappingResolver {...commonProps} />
      case 'cross-district-city-mappings':
        return <DistrictConflictResolver {...commonProps} />
      case 'probable-duplicate-stops':
        return <DuplicateStopResolver {...commonProps} />
      case 'route-stop-sequence-gaps':
        return <SequenceResolver {...commonProps} />
      case 'out-of-bounds-coordinates':
        return <CoordinateResolver {...commonProps} />
      case 'route-endpoint-mismatch':
        return <EndpointResolver {...commonProps} />
      case 'required-custom-fields-missing':
        return <CustomFieldResolver {...commonProps} />
      default:
        return (
          <div className="p-6 text-[13.5px] text-[#44474E]">
            Unsupported check workflow: {loadedDetail.checkId}
          </div>
        )
    }
  }

  return (
    <motion.div
      key="resolution-modal-backdrop"
      variants={prefersReduced ? undefined : INTEGRITY_BACKDROP_VARIANTS}
      initial="hidden"
      animate="visible"
      exit="exit"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) attemptClose()
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B2341]/45 backdrop-blur-[4px] p-0 sm:p-4"
    >
      <motion.div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="resolution-modal-title"
        variants={prefersReduced ? undefined : INTEGRITY_MODAL_VARIANTS}
        initial="hidden"
        animate="visible"
        exit="exit"
        className="flex h-full w-full sm:h-auto sm:max-h-[88dvh] sm:w-[74vw] sm:max-w-[1150px] flex-col overflow-hidden sm:rounded-[20px] bg-white shadow-[0_24px_60px_rgba(11,35,65,0.22)] border border-[#E5E3DF]"
      >
        {/* Sticky Header */}
        <div className="border-b border-[#E5E3DF] bg-[#FBF9F5] px-6 py-4 space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B2341] text-white">
                {mode === 'view' ? (
                  <Eye className="h-5 w-5" />
                ) : (
                  <ClipboardCheck className="h-5 w-5" />
                )}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    id="resolution-modal-title"
                    className="text-[18px] font-bold text-[#000D21] truncate"
                  >
                    {mode === 'view'
                      ? `Inspect Record · ${finding?.recordName ?? detail?.recordName ?? ''}`
                      : `Resolve · ${detail?.checkTitle ?? finding?.recordName ?? ''}`}
                  </h2>
                  {(detail?.severity ?? finding?.severity) && (
                    <span className="rounded-full bg-[#FC7728]/14 px-2.5 py-0.5 text-[11px] font-bold text-[#A04100]">
                      {detail?.severity ?? finding?.severity}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-[#44474E]">
                  <button
                    type="button"
                    onClick={() => void handleCopyId()}
                    className="inline-flex items-center gap-1 rounded-md bg-white border border-[#DEDCD7] px-2 py-0.5 font-mono text-[11.5px] text-[#0B2341] hover:bg-[#F5F3EF]"
                  >
                    <span>{detail?.recordId ?? finding?.recordId}</span>
                    {copiedId ? (
                      <Check className="h-3 w-3 text-[#00522C]" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                  </button>
                  <span>{detail?.recordName ?? finding?.recordName}</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={attemptClose}
              aria-label="Close modal"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#DEDCD7] bg-white text-[#44474E] hover:bg-[#F5F3EF] hover:text-[#000D21]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {mode === 'resolve' && !outcome && (
            <ResolutionStepper
              currentStep={step}
              onSelectStep={(nextStep) => {
                if (nextStep === 3 && !draft.actionType) return
                setSubmitError(null)
                setStep(nextStep)
              }}
              canNavigateToStep={(target) => {
                if (target <= 2) return Boolean(detail)
                return Boolean(detail && draft.actionType && !draft.validationError)
              }}
            />
          )}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {discardWarn && (
            <div className="mb-4 rounded-xl border border-[#FC7728]/40 bg-[#FFF8F2] p-3.5 flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <span className="font-semibold text-[#A04100]">
                You have unsaved resolution edits. Discard changes and close?
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDiscardWarn(false)}
                  className="rounded-lg border border-[#DEDCD7] bg-white px-3 py-1 text-[12px] font-semibold"
                >
                  Keep Editing
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg bg-[#BA1A1A] px-3 py-1 text-[12px] font-semibold text-white"
                >
                  Discard &amp; Close
                </button>
              </div>
            </div>
          )}

          {submitError && (
            <div className="mb-4 rounded-xl border border-[#BA1A1A]/30 bg-[#FFF8F6] p-3.5 flex items-start gap-2.5 text-[13px] font-medium text-[#BA1A1A]">
              <ShieldAlert className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          {isLoading ? (
            <div className="space-y-3 py-4">
              <div className="h-24 rounded-xl bg-[#F5F3EF] animate-pulse" />
              <div className="h-44 rounded-xl bg-[#F5F3EF] animate-pulse" />
            </div>
          ) : isError || !detail ? (
            <div className="py-12 text-center space-y-3">
              <AlertTriangle className="h-8 w-8 text-[#BA1A1A] mx-auto" />
              <p className="text-[14px] font-semibold text-[#BA1A1A]">
                {error instanceof Error ? error.message : 'Unable to fetch authorized finding record.'}
              </p>
              <button
                type="button"
                onClick={() => void refetch()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#0B2341] px-4 py-2 text-[13px] font-semibold text-[#0B2341]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Fetch
              </button>
            </div>
          ) : outcome ? (
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              className="rounded-2xl border border-[#E5E3DF] bg-[#FBF9F5] p-6 space-y-4 text-center max-w-xl mx-auto my-4"
            >
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#00522C]/12 text-[#00522C] mx-auto">
                {outcome.verificationStatus === 'RESOLVED' ||
                outcome.verificationStatus === 'VERIFIED_EXCEPTION' ? (
                  <CheckCircle2 className="h-6 w-6" />
                ) : (
                  <AlertTriangle className="h-6 w-6 text-[#A04100]" />
                )}
              </div>
              <div className="space-y-1">
                <div className="text-[18px] font-bold text-[#000D21]">{outcome.outcomeLabel}</div>
                <p className="text-[13.5px] text-[#44474E]">{outcome.message}</p>
                {outcome.updatedCheckCount >= 0 && (
                  <p className="text-[12.5px] font-semibold text-[#0B2341] pt-1">
                    Updated category finding count: {outcome.updatedCheckCount.toLocaleString()}
                  </p>
                )}
              </div>

              {outcome.verificationStatus === 'SAVED_RECHECK_PENDING' && (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => void handleRetryRevalidationOnly()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B2341] px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-[#0B2341]/90 disabled:opacity-60"
                >
                  <RefreshCw className={`h-4 w-4 ${isPending ? 'animate-spin' : ''}`} />
                  Retry Verification Only
                </button>
              )}
            </motion.div>
          ) : mode === 'view' ? (
            <ReviewEvidencePanel detail={detail} />
          ) : (
            <AnimatePresence mode="wait">
              {step === 1 && (
                <motion.div
                  key="step-1"
                  variants={prefersReduced ? undefined : INTEGRITY_STEP_VARIANTS}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                >
                  <ReviewEvidencePanel detail={detail} />
                </motion.div>
              )}
              {step === 2 && (
                <motion.div
                  key="step-2"
                  variants={prefersReduced ? undefined : INTEGRITY_STEP_VARIANTS}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                >
                  {renderResolverEditor(detail)}
                </motion.div>
              )}
              {step === 3 && (
                <motion.div
                  key="step-3"
                  variants={prefersReduced ? undefined : INTEGRITY_STEP_VARIANTS}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                >
                  <ChangePreview
                    draft={draft}
                    reason={draft.reason}
                    onReasonChange={(reason) => setDraft((prev) => ({ ...prev, reason }))}
                    requireReason={requireReason}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          )}
        </div>

        {/* Sticky Action Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E3DF] bg-[#FBF9F5] px-6 py-3.5">
          {outcome ? (
            <>
              <div className="text-[12px] text-[#44474E]">
                {outcome.historyId ? `Logged as Resolution #${outcome.historyId}` : 'Live check complete'}
              </div>
              <div className="flex items-center gap-2.5 ml-auto">
                {outcome.verificationStatus === 'STILL_NEEDS_REVIEW' && (
                  <button
                    type="button"
                    onClick={() => {
                      setOutcome(null)
                      setStep(2)
                    }}
                    className="rounded-[9px] border border-[#0B2341] bg-white px-4 py-2 text-[13px] font-semibold text-[#0B2341]"
                  >
                    Adjust Resolution
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-[9px] bg-[#0B2341] px-5 py-2 text-[13px] font-semibold text-white hover:bg-[#0B2341]/90"
                >
                  Done &amp; Return to Findings
                </button>
              </div>
            </>
          ) : mode === 'view' ? (
            <>
              <button
                type="button"
                onClick={attemptClose}
                className="rounded-[9px] border border-[#DEDCD7] bg-white px-4 py-2 text-[13px] font-semibold text-[#000D21]"
              >
                Close Inspector
              </button>
              <button
                type="button"
                onClick={onSwitchToResolve}
                className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#0B2341] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#0B2341]/90"
              >
                <ClipboardCheck className="h-4 w-4" />
                Review &amp; Resolve
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={attemptClose}
                  className="rounded-[9px] border border-[#DEDCD7] bg-white px-4 py-2 text-[13px] font-semibold text-[#44474E] hover:bg-[#F5F3EF]"
                >
                  Cancel
                </button>
                {step > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitError(null)
                      setStep((prev) => (prev === 3 ? 2 : 1))
                    }}
                    className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#DEDCD7] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#000D21] hover:bg-[#F5F3EF]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2.5 ml-auto">
                {step === 1 && (
                  <motion.button
                    type="button"
                    disabled={!detail}
                    whileTap={prefersReduced ? undefined : { scale: INTEGRITY_TAP_SCALE }}
                    onClick={() => setStep(2)}
                    className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#0B2341] px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50 hover:bg-[#0B2341]/90"
                  >
                    Proceed to Edit &amp; Resolve
                    <ArrowRight className="h-3.5 w-3.5" />
                  </motion.button>
                )}

                {step === 2 && (
                  <motion.button
                    type="button"
                    disabled={!draft.actionType || Boolean(draft.validationError)}
                    whileTap={prefersReduced ? undefined : { scale: INTEGRITY_TAP_SCALE }}
                    onClick={() => {
                      setSubmitError(null)
                      setStep(3)
                    }}
                    className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#0B2341] px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-45 hover:bg-[#0B2341]/90"
                  >
                    Preview Changes
                    <ArrowRight className="h-3.5 w-3.5" />
                  </motion.button>
                )}

                {step === 3 && (
                  <motion.button
                    type="button"
                    disabled={
                      isPending ||
                      Boolean(draft.validationError) ||
                      (requireReason && draft.reason.trim().length < 5)
                    }
                    whileTap={prefersReduced ? undefined : { scale: INTEGRITY_TAP_SCALE }}
                    onClick={() => void handleConfirmSubmit()}
                    className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#00522C] px-5 py-2 text-[13px] font-semibold text-white disabled:opacity-50 hover:bg-[#00522C]/90"
                  >
                    {isPending ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        Saving &amp; Revalidating...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        Confirm &amp; Save
                      </>
                    )}
                  </motion.button>
                )}
              </div>
            </>
          )}
        </div>
      </motion.div>
    </motion.div>
  )
}

export function ResolutionModal(props: ResolutionModalProps) {
  return createPortal(
    <AnimatePresence>
      {props.open && props.finding && (
        <ResolutionModalDialog
          key={`${props.checkId ?? ''}-${props.finding.findingKey}`}
          mode={props.mode}
          checkId={props.checkId}
          finding={props.finding}
          onClose={props.onClose}
          onSwitchToResolve={props.onSwitchToResolve}
          onOutcomeResolved={props.onOutcomeResolved}
        />
      )}
    </AnimatePresence>,
    document.body,
  )
}
