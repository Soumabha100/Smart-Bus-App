import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { AlertTriangle, Eye, EyeOff, Loader2, ShieldAlert, Trash2, X } from 'lucide-react'
import { adminApi, AdminApiError } from '../api/adminApi'
import { getFocusableElements } from '../utils/modalFocus'
import { RouteCorridorText, RouteDirectionBadge } from './RouteDirectionBadge'
import {
  ADMIN_DRAWER_SPRING,
  ADMIN_EASE,
  ADMIN_EXIT_EASE,
  ADMIN_TAP_SCALE,
} from './adminMotionConfig'

export interface RouteDeleteSummary {
  routeId: string
  routeNumber: string
  direction: string
  originName: string
  destinationName: string
  hasService: boolean
  stopCount: number
}

interface RouteDeleteModalProps {
  open: boolean
  target: RouteDeleteSummary | null
  onClose: () => void
  onDeleted: (deletedKey: string, routeLabel: string) => void
}

export function RouteDeleteModal({
  open,
  target,
  onClose,
  onDeleted,
}: RouteDeleteModalProps) {
  const prefersReduced = useReducedMotion()
  const modalRef = useRef<HTMLDivElement | null>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)

  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const routeKey = target?.routeId ?? null
  const sessionKey = open && routeKey ? routeKey : ''
  const [prevSessionKey, setPrevSessionKey] = useState(sessionKey)
  if (sessionKey !== prevSessionKey) {
    setPrevSessionKey(sessionKey)
    setPassword('')
    setShowPw(false)
    setSubmitError(null)
  }

  const {
    data: impact,
    isLoading: loadingImpact,
    isError: isImpactError,
    error: impactErrObj,
  } = useQuery({
    queryKey: ['admin-route-delete-impact', routeKey],
    queryFn: () => adminApi.deleteImpact('bus_routes', routeKey!),
    enabled: open && Boolean(routeKey),
    gcTime: 0,
  })

  useEffect(() => {
    if (!open) return
    previousFocusRef.current = document.activeElement as HTMLElement | null
    const focusTimer = window.setTimeout(() => {
      const focusables = getFocusableElements(modalRef.current)
      focusables[0]?.focus()
    }, 50)

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        e.preventDefault()
        onClose()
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
    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', onKeyDown)
      previousFocusRef.current?.focus?.()
    }
  }, [open, submitting, onClose])

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!routeKey || !impact?.eligibleForDelete || !password) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      const reauth = await adminApi.reauth(password, 'DELETE:bus_routes', routeKey)
      await adminApi.deleteRecord('bus_routes', routeKey, reauth.reauthToken, impact.revision)
      onDeleted(routeKey, impact.displayName || target?.routeNumber || routeKey)
    } catch (err) {
      if (err instanceof AdminApiError) {
        setSubmitError(err.message)
      } else {
        setSubmitError('Failed to verify password or delete route.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (typeof document === 'undefined') return null

  const impactErrorMsg = isImpactError
    ? impactErrObj instanceof Error
      ? impactErrObj.message
      : 'Unable to check route dependencies.'
    : null

  return createPortal(
    <AnimatePresence>
      {open && target && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="route-delete-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: ADMIN_EASE }}
            onClick={() => {
              if (!submitting) onClose()
            }}
            className="fixed inset-0 bg-[#0B2341]/45 backdrop-blur-[4px]"
            aria-hidden="true"
          />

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
            className="relative z-10 w-full max-w-[480px] rounded-[18px] bg-white border border-[#E5E2DC] shadow-2xl overflow-hidden"
          >
            <header className="px-5 py-4 border-b border-[#E5E2DC] bg-[#FBF9F5] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[#FFDAD6] text-[#BA1A1A] inline-flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </span>
                <h2 id="route-delete-title" className="text-[16px] font-bold text-[#000D21] truncate">
                  Delete bus route?
                </h2>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: ADMIN_TAP_SCALE }}
                onClick={onClose}
                disabled={submitting}
                aria-label="Close delete confirmation"
                className="w-8 h-8 rounded-lg border border-[#E5E2DC] bg-white text-[#44474E] hover:text-[#000D21] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </motion.button>
            </header>

            <div className="p-5 space-y-4">
              {/* Target Route Summary Card */}
              <div className="rounded-xl bg-[#F5F3EF] border border-[#E5E2DC] p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[15px] font-bold text-[#000D21] tabular-nums">
                      {target.routeNumber}
                    </span>
                    <RouteDirectionBadge direction={target.direction} />
                  </div>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                      target.hasService
                        ? 'bg-[#00522C]/10 text-[#00522C] border-[#00522C]/20'
                        : 'bg-white text-[#44474E] border-[#E5E2DC]'
                    }`}
                  >
                    {target.hasService ? 'Linked service' : 'Directory only'}
                  </span>
                </div>

                <div className="text-[13px]">
                  <RouteCorridorText
                    origin={target.originName}
                    destination={target.destinationName}
                    direction={target.direction}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <code className="text-[11.5px] font-mono text-[#44474E] bg-white px-2 py-0.5 rounded border border-[#E5E2DC]">
                    {target.routeId}
                  </code>
                  <span className="text-[12px] text-[#44474E] tabular-nums">
                    {target.stopCount} ordered {target.stopCount === 1 ? 'stop' : 'stops'}
                  </span>
                </div>
              </div>

              {loadingImpact && (
                <div className="flex items-center gap-2 text-[13px] text-[#44474E] py-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#0B2341]" />
                  <span>Inspecting attached bus services and stop visit cascades…</span>
                </div>
              )}

              {impactErrorMsg && (
                <div className="rounded-xl bg-[#FFDAD6] border border-[#BA1A1A]/35 p-3 text-[13px] text-[#93000A]">
                  {impactErrorMsg}
                </div>
              )}

              {impact && !loadingImpact && (
                <>
                  {!impact.eligibleForDelete ? (
                    <div className="rounded-xl bg-[#FFDAD6] border border-[#BA1A1A]/35 p-3.5 text-[13px] text-[#93000A] flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold">Deletion blocked by attached Bus Service</div>
                        <p className="mt-1 text-[12.5px] leading-relaxed">
                          {impact.blockReason ??
                            'Remove the linked Bus Service first before deleting this directional route.'}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[13px] text-[#44474E] leading-relaxed">
                      This permanently removes the route and detaches its ordered stop visits. Master bus stop records remain untouched in PostgreSQL.
                    </p>
                  )}

                  {impact.impacts.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#44474E]">
                        Dependency &amp; Cascade Check
                      </div>
                      <ul className="space-y-1.5">
                        {impact.impacts.map((item, idx) => (
                          <li
                            key={`${item.table}-${idx}`}
                            className="flex items-center justify-between gap-3 rounded-lg border border-[#E5E2DC] px-3 py-2 text-[12px]"
                          >
                            <div className="min-w-0">
                              <span className="font-mono font-semibold text-[#0B2341]">
                                {item.table}
                              </span>
                              <p className="text-[#44474E] truncate">{item.description}</p>
                            </div>
                            <span
                              className={`shrink-0 px-2 py-0.5 rounded font-semibold tabular-nums ${
                                item.effect === 'BLOCKS_DELETE' || item.effect === 'BLOCKS'
                                  ? 'bg-[#FFDAD6] text-[#93000A]'
                                  : item.effect === 'CASCADES'
                                    ? 'bg-[#FFDBCB] text-[#341000]'
                                    : 'bg-[#DCFCE7] text-[#15803D]'
                              }`}
                            >
                              {item.count} {item.effect}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {impact.eligibleForDelete ? (
                    <form
                      onSubmit={handleConfirmDelete}
                      className="space-y-3 pt-2 border-t border-[#E5E2DC]"
                    >
                      <label
                        htmlFor="route-delete-pw"
                        className="block text-[12px] font-semibold text-[#000D21]"
                      >
                        Enter your administrator password to authorize deletion
                      </label>
                      <div className="relative">
                        <input
                          id="route-delete-pw"
                          type={showPw ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
                          autoComplete="current-password"
                          placeholder="Current administrator password"
                          className="w-full h-10 rounded-lg border border-[#E5E2DC] px-3 pr-10 text-[13px] text-[#000D21] focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPw((v) => !v)}
                          aria-label={showPw ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-2.5 text-[#44474E] hover:text-[#000D21] cursor-pointer"
                        >
                          {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>

                      {submitError && (
                        <p className="text-[12px] font-medium text-[#BA1A1A]">{submitError}</p>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <motion.button
                          type="button"
                          whileTap={{ scale: ADMIN_TAP_SCALE }}
                          onClick={onClose}
                          disabled={submitting}
                          className="h-9 px-4 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] hover:bg-[#F5F3EF] cursor-pointer disabled:opacity-50"
                        >
                          Cancel
                        </motion.button>
                        <motion.button
                          type="submit"
                          whileTap={{ scale: ADMIN_TAP_SCALE }}
                          disabled={submitting || !password}
                          className="h-9 px-4 rounded-lg bg-[#BA1A1A] text-white text-[13px] font-medium hover:bg-[#93000A] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {submitting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                          <span>{submitting ? 'Deleting…' : 'Delete Route'}</span>
                        </motion.button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E2DC]">
                      <motion.button
                        type="button"
                        whileTap={{ scale: ADMIN_TAP_SCALE }}
                        onClick={onClose}
                        className="h-9 px-4 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] hover:bg-[#F5F3EF] cursor-pointer"
                      >
                        Cancel
                      </motion.button>
                      <button
                        type="button"
                        disabled
                        className="h-9 px-4 rounded-lg bg-[#BA1A1A]/40 text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-not-allowed"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Route</span>
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
