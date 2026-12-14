import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  Check,
  Copy,
  ExternalLink,
  GitBranch,
  Loader2,
  Save,
  X,
} from 'lucide-react'
import { adminApi, AdminApiError } from '../api/adminApi'
import { CustomFieldsSection } from './CustomFieldsSection'
import { copyToClipboard } from '../utils/copyToClipboard'
import { ADMIN_DRAWER_SPRING, ADMIN_EASE, ADMIN_TAP_SCALE } from './adminMotionConfig'

const operatorSchema = z.object({
  operatorId: z
    .string()
    .trim()
    .min(2, 'Operator ID must be at least 2 characters.')
    .max(64, 'Operator ID cannot exceed 64 characters.')
    .regex(/^[A-Za-z0-9_-]+$/, 'Use only letters, numbers, underscores, or hyphens.'),
  operatorName: z
    .string()
    .trim()
    .min(1, 'Operator name is required.')
    .max(200, 'Operator name cannot exceed 200 characters.'),
  serviceType: z.enum(['Private', 'Government']),
})

type OperatorFormValues = z.infer<typeof operatorSchema>

export interface OperatorConflictInfo {
  message: string
  rev?: number
  state?: Record<string, unknown>
}

interface OperatorFormModalProps {
  open: boolean
  mode: 'create' | 'edit'
  operatorKey: string | null
  reloadNonce?: number
  onClose: () => void
  onSaved: (info: { mode: 'create' | 'edit'; operatorName: string; operatorId: string }) => void
  onConflict: (conflict: OperatorConflictInfo) => void
}

function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return []
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((el) => el.offsetParent !== null)
}

export function OperatorFormModal({
  open,
  mode,
  operatorKey,
  reloadNonce = 0,
  onClose,
  onSaved,
  onConflict,
}: OperatorFormModalProps) {
  const prefersReduced = useReducedMotion()
  const modalRef = useRef<HTMLDivElement | null>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)

  const [customFields, setCustomFields] = useState<Record<string, unknown>>({})
  const [customDirty, setCustomDirty] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [copiedId, setCopiedId] = useState(false)

  const {
    data: detail,
    isLoading: loadingDetail,
    isError: detailError,
    error: detailErrObj,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: ['admin-operator-detail', operatorKey, reloadNonce],
    queryFn: () => adminApi.getRecord('bus_operators', operatorKey!),
    enabled: open && mode === 'edit' && Boolean(operatorKey),
  })

  const syncedFormValues = useMemo<OperatorFormValues>(() => {
    if (mode === 'create' || !detail) {
      return {
        operatorId: '',
        operatorName: '',
        serviceType: 'Private',
      }
    }
    const svcType =
      String(detail.data.service_type ?? 'Private') === 'Government' ? 'Government' : 'Private'
    return {
      operatorId: String(detail.data.operator_id ?? operatorKey ?? ''),
      operatorName: String(detail.data.operator_name ?? ''),
      serviceType: svcType,
    }
  }, [mode, detail, operatorKey])

  const syncKey = open
    ? `${mode}:${operatorKey ?? 'new'}:${detail?.revision ?? 0}:${reloadNonce}`
    : ''
  const [prevSyncKey, setPrevSyncKey] = useState(syncKey)
  if (syncKey !== prevSyncKey) {
    setPrevSyncKey(syncKey)
    setServerError(null)
    setFieldErrors({})
    setConfirmDiscard(false)
    setCustomDirty(false)
    setCustomFields(mode === 'edit' && detail ? detail.customValues ?? {} : {})
  }

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<OperatorFormValues>({
    resolver: zodResolver(operatorSchema),
    values: syncedFormValues,
  })

  const hasUnsavedChanges = isDirty || customDirty

  const attemptClose = useCallback(() => {
    if (isSubmitting) return
    if (hasUnsavedChanges && !confirmDiscard) {
      setConfirmDiscard(true)
      return
    }
    setConfirmDiscard(false)
    onClose()
  }, [isSubmitting, hasUnsavedChanges, confirmDiscard, onClose])

  // Capture opener focus when modal opens and restore on close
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

  // Trap focus and handle Escape-to-close while modal is open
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

  const dependentServices = useMemo(
    () => detail?.relationships?.services ?? [],
    [detail?.relationships?.services],
  )
  const linkedRouteCount = useMemo(() => {
    const uniqueRoutes = new Set(dependentServices.map((s) => String(s.route_id ?? '')))
    return uniqueRoutes.size
  }, [dependentServices])

  const handleCopyId = async () => {
    if (mode !== 'edit' || !operatorKey) return
    if (await copyToClipboard(operatorKey)) {
      setCopiedId(true)
      window.setTimeout(() => setCopiedId(false), 1400)
    }
  }

  const onSubmit = async (values: OperatorFormValues) => {
    setServerError(null)
    setFieldErrors({})
    try {
      if (mode === 'create') {
        const cleanId = values.operatorId.trim().toUpperCase()
        const created = await adminApi.createRecord('bus_operators', {
          operator_id: cleanId,
          operator_name: values.operatorName.trim(),
          service_type: values.serviceType,
          customFields,
        })
        onSaved({
          mode: 'create',
          operatorName: values.operatorName.trim(),
          operatorId: String(created.key || cleanId),
        })
      } else if (operatorKey && detail) {
        await adminApi.updateRecord('bus_operators', operatorKey, detail.revision, {
          operator_name: values.operatorName.trim(),
          service_type: values.serviceType,
          customFields,
        })
        onSaved({
          mode: 'edit',
          operatorName: values.operatorName.trim(),
          operatorId: operatorKey,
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
      } else {
        setServerError(error instanceof Error ? error.message : 'Failed to save operator.')
      }
    }
  }

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-labelledby="operator-modal-title"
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
            initial={prefersReduced ? false : { opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReduced
                ? { opacity: 0 }
                : {
                    opacity: 0,
                    scale: 0.98,
                    transition: { duration: 0.18, ease: ADMIN_EASE },
                  }
            }
            transition={prefersReduced ? { duration: 0 } : ADMIN_DRAWER_SPRING}
            className="relative z-10 w-[94vw] md:w-[70vw] max-w-[1100px] max-h-[85vh] rounded-[18px] bg-white border border-[#E5E2DC] shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Sticky Modal Header */}
            <header className="sticky top-0 z-10 bg-white border-b border-[#E5E2DC] px-6 py-4 flex items-start justify-between gap-4 shrink-0">
              <div className="flex items-start gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[#0B2341] text-white inline-flex items-center justify-center shrink-0 mt-0.5">
                  <Building2 className="w-4 h-4 text-[#FC7728]" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2
                      id="operator-modal-title"
                      className="text-[18px] font-bold text-[#000D21] leading-tight"
                    >
                      {mode === 'create' ? 'Create Bus Operator' : 'Edit Bus Operator'}
                    </h2>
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
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    {mode === 'edit' && operatorKey ? (
                      <>
                        <code className="text-[12px] font-mono text-[#44474E] bg-[#FBF9F5] px-2 py-0.5 rounded border border-[#E5E2DC]">
                          {operatorKey}
                        </code>
                        <button
                          type="button"
                          onClick={() => void handleCopyId()}
                          className="inline-flex items-center gap-1 text-[12px] font-medium text-[#0B2341] hover:underline cursor-pointer"
                        >
                          {copiedId ? (
                            <span className="inline-flex items-center gap-1 text-[#15803D]">
                              <Check className="w-3.5 h-3.5" /> Copied
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1">
                              <Copy className="w-3.5 h-3.5" /> Copy ID
                            </span>
                          )}
                        </button>
                      </>
                    ) : (
                      <p className="text-[12px] text-[#44474E]">
                        Add a state corporation or private bus syndicate to the West Bengal catalog.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <motion.button
                type="button"
                whileTap={{ scale: ADMIN_TAP_SCALE }}
                onClick={() => attemptClose()}
                disabled={isSubmitting}
                aria-label="Close modal"
                className="w-8 h-8 rounded-lg border border-[#E5E2DC] text-[#44474E] hover:text-[#000D21] hover:bg-[#FBF9F5] flex items-center justify-center shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
              >
                <X className="w-4 h-4" />
              </motion.button>
            </header>

            {/* Unsaved Changes Guard Banner */}
            <AnimatePresence>
              {confirmDiscard && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.16, ease: ADMIN_EASE }}
                  className="bg-[#FFF7F0] border-b border-[#FC7728]/35 px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 overflow-hidden shrink-0"
                >
                  <div className="flex items-center gap-2 text-[13px] font-medium text-[#341000]">
                    <AlertTriangle className="w-4 h-4 text-[#A04100] shrink-0" />
                    <span>You have unsaved changes. Discard them and close?</span>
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

            {/* Independently Scrollable Modal Body */}
            <form
              id="operator-modal-form"
              onSubmit={handleSubmit(onSubmit)}
              className="flex-1 overflow-y-auto px-6 py-5 space-y-5 admin-table-scroll"
              noValidate
            >
              {mode === 'edit' && loadingDetail && (
                <div className="space-y-4" aria-busy="true">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="h-16 rounded-xl bg-[#F5F3EF] animate-pulse" />
                    <div className="h-16 rounded-xl bg-[#F5F3EF] animate-pulse" />
                    <div className="h-16 rounded-xl bg-[#F5F3EF] animate-pulse" />
                  </div>
                  <div className="h-44 rounded-xl bg-[#F5F3EF] animate-pulse" />
                </div>
              )}

              {mode === 'edit' && detailError && !loadingDetail && (
                <div className="rounded-xl bg-[#FFDAD6] border border-[#BA1A1A]/35 p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[13px] text-[#93000A]">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>
                      {detailErrObj instanceof Error
                        ? detailErrObj.message
                        : 'Failed to load operator details.'}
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

              {(mode === 'create' || (!loadingDetail && !detailError && detail)) && (
                <>
                  {serverError && (
                    <div
                      role="alert"
                      className="rounded-xl bg-[#FFDAD6] border border-[#BA1A1A]/35 px-4 py-3 text-[13px] font-medium text-[#93000A] flex items-center gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{serverError}</span>
                    </div>
                  )}

                  {/* Core Operator Attributes */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                    <div className="md:col-span-4">
                      <label
                        htmlFor="op-id-input"
                        className="block text-[12px] font-semibold text-[#000D21] mb-1.5"
                      >
                        Operator ID
                        {mode === 'edit' && (
                          <span className="ml-1.5 text-[11px] font-normal text-[#44474E]">
                            (Read-only)
                          </span>
                        )}
                      </label>
                      <input
                        id="op-id-input"
                        type="text"
                        disabled={mode === 'edit'}
                        placeholder="OP_NBSTC"
                        {...register('operatorId')}
                        className="w-full h-10 rounded-lg border border-[#E5E2DC] bg-white px-3 text-[13px] font-mono text-[#000D21] placeholder:text-[#44474E]/60 focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15 focus:outline-none disabled:bg-[#F5F3EF] disabled:text-[#44474E] transition-all"
                      />
                      {(errors.operatorId?.message || fieldErrors.operator_id) && (
                        <p className="text-[11px] font-medium text-[#BA1A1A] mt-1">
                          {errors.operatorId?.message ?? fieldErrors.operator_id}
                        </p>
                      )}
                    </div>

                    <div className="md:col-span-5">
                      <label
                        htmlFor="op-name-input"
                        className="block text-[12px] font-semibold text-[#000D21] mb-1.5"
                      >
                        Operator Name
                      </label>
                      <input
                        id="op-name-input"
                        type="text"
                        placeholder="e.g. North Bengal State Transport Corporation"
                        {...register('operatorName')}
                        className="w-full h-10 rounded-lg border border-[#E5E2DC] bg-white px-3 text-[13px] text-[#000D21] placeholder:text-[#44474E]/60 focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15 focus:outline-none transition-all"
                      />
                      {(errors.operatorName?.message || fieldErrors.operator_name) && (
                        <p className="text-[11px] font-medium text-[#BA1A1A] mt-1">
                          {errors.operatorName?.message ?? fieldErrors.operator_name}
                        </p>
                      )}
                    </div>

                    <div className="md:col-span-3">
                      <label
                        htmlFor="op-type-select"
                        className="block text-[12px] font-semibold text-[#000D21] mb-1.5"
                      >
                        Service Type
                      </label>
                      <select
                        id="op-type-select"
                        {...register('serviceType')}
                        className="w-full h-10 rounded-lg border border-[#E5E2DC] bg-white px-3 text-[13px] font-medium text-[#000D21] focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15 focus:outline-none transition-all cursor-pointer"
                      >
                        <option value="Private">Private</option>
                        <option value="Government">Government</option>
                      </select>
                      {(errors.serviceType?.message || fieldErrors.service_type) && (
                        <p className="text-[11px] font-medium text-[#BA1A1A] mt-1">
                          {errors.serviceType?.message ?? fieldErrors.service_type}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Custom Fields Section (when configured in Admin Custom Fields) */}
                  <CustomFieldsSection
                    resourceType="bus_operators"
                    values={customFields}
                    fieldErrors={fieldErrors}
                    onChange={(next) => {
                      setCustomFields(next)
                      setCustomDirty(true)
                    }}
                  />

                  {/* Edit Mode: Linked Routes Summary & Mini Dependent Services Table */}
                  {mode === 'edit' && (
                    <div className="space-y-2.5 pt-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <GitBranch className="w-4 h-4 text-[#0B2341]" />
                          <h3 className="text-[12px] font-semibold uppercase tracking-wider text-[#44474E]">
                            Linked Routes &amp; Dependent Services
                          </h3>
                        </div>
                        <div className="flex items-center gap-2 text-[12px]">
                          <span className="px-2.5 py-0.5 rounded-md bg-[#F5F3EF] border border-[#E5E2DC] font-medium text-[#000D21] tabular-nums">
                            {linkedRouteCount} Linked {linkedRouteCount === 1 ? 'Route' : 'Routes'}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-md bg-[#0B2341]/5 border border-[#0B2341]/15 font-medium text-[#0B2341] tabular-nums">
                            {dependentServices.length} Dependent{' '}
                            {dependentServices.length === 1 ? 'Service' : 'Services'}
                          </span>
                        </div>
                      </div>

                      {dependentServices.length === 0 ? (
                        <div className="rounded-xl border border-[#E5E2DC] bg-[#FBF9F5]/60 px-4 py-6 text-center text-[13px] text-[#44474E]">
                          No bus services or routes are currently linked to this operator.
                        </div>
                      ) : (
                        <div className="border border-[#E5E2DC] rounded-xl overflow-hidden bg-white">
                          <div className="max-h-[240px] overflow-y-auto admin-table-scroll">
                            <table className="w-full text-left border-collapse text-[12.5px]">
                              <thead className="sticky top-0 z-10 bg-[#FAF8F4] border-b border-[#E5E2DC] text-[11px] font-semibold uppercase tracking-wider text-[#44474E]">
                                <tr>
                                  <th className="py-2 px-3.5">Route Code</th>
                                  <th className="py-2 px-3">Published Service Name</th>
                                  <th className="py-2 px-3">Direction</th>
                                  <th className="py-2 px-3 text-right">Min Fare</th>
                                  <th className="py-2 px-3">Route ID</th>
                                  <th className="py-2 px-3.5 text-right">Open</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#E5E2DC]/80">
                                {dependentServices.map((svc) => {
                                  const rid = String(svc.route_id ?? '')
                                  const fareVal =
                                    svc.min_fare_inr !== null &&
                                    svc.min_fare_inr !== undefined &&
                                    svc.min_fare_inr !== ''
                                      ? `₹${Number(svc.min_fare_inr).toLocaleString('en-IN')}`
                                      : '—'
                                  return (
                                    <tr key={rid} className="hover:bg-[#FBF9F5]/80">
                                      <td className="py-2 px-3.5 font-semibold text-[#000D21] tabular-nums whitespace-nowrap">
                                        {String(svc.public_route_number ?? rid)}
                                      </td>
                                      <td className="py-2 px-3 text-[#000D21] max-w-[260px] truncate">
                                        {String(svc.published_bus_name ?? '—')}
                                      </td>
                                      <td className="py-2 px-3 text-[#44474E] whitespace-nowrap">
                                        {String(svc.direction ?? '—')}
                                      </td>
                                      <td className="py-2 px-3 text-right font-semibold text-[#000D21] tabular-nums whitespace-nowrap">
                                        {fareVal}
                                      </td>
                                      <td className="py-2 px-3 font-mono text-[11px] text-[#44474E] whitespace-nowrap">
                                        {rid}
                                      </td>
                                      <td className="py-2 px-3.5 text-right whitespace-nowrap">
                                        <Link
                                          to={`/admin/services/${encodeURIComponent(rid)}/edit`}
                                          className="inline-flex items-center gap-1 text-[12px] font-medium text-[#0B2341] hover:underline"
                                        >
                                          <span>Edit</span>
                                          <ExternalLink className="w-3 h-3" />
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
                    </div>
                  )}
                </>
              )}
            </form>

            {/* Sticky Modal Footer */}
            <footer className="sticky bottom-0 z-10 bg-[#FBF9F5] border-t border-[#E5E2DC] px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="text-[12px] text-[#44474E]">
                {mode === 'edit' && detail?.data.created_at
                  ? `Created ${new Date(String(detail.data.created_at)).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })}`
                  : 'All fields are validated before persisting to PostgreSQL.'}
              </div>

              <div className="flex items-center gap-2.5">
                <motion.button
                  type="button"
                  whileTap={{ scale: ADMIN_TAP_SCALE }}
                  onClick={() => attemptClose()}
                  disabled={isSubmitting}
                  className="h-9 px-4 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] hover:bg-[#F5F3EF] transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                >
                  Cancel
                </motion.button>
                <motion.button
                  type="submit"
                  form="operator-modal-form"
                  whileTap={{ scale: ADMIN_TAP_SCALE }}
                  disabled={isSubmitting || (mode === 'edit' && (loadingDetail || detailError))}
                  className="h-9 px-4 rounded-lg bg-[#0B2341] text-white text-[13px] font-medium hover:bg-[#0D284B] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] focus-visible:ring-offset-1"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5 text-[#FC7728]" />
                  )}
                  <span>
                    {isSubmitting
                      ? 'Saving…'
                      : mode === 'create'
                        ? 'Create Operator'
                        : 'Save Changes'}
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
