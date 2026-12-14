import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  AlertTriangle,
  Eye,
  EyeOff,
  Info,
  Loader2,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react'
import { adminApi, AdminApiError } from '../api/adminApi'
import {
  ADMIN_DRAWER_SPRING,
  ADMIN_EASE,
  ADMIN_EXIT_EASE,
  ADMIN_TAP_SCALE,
} from './adminMotionConfig'
import { getFocusableElements } from '../utils/modalFocus'

export interface CityDeleteSummary {
  cityId: string
  cityName: string
  district?: string
  state?: string
  stopCount?: number
}

interface CityDeleteModalProps {
  open: boolean
  city: CityDeleteSummary | null
  onClose: () => void
  onDeleted: (deletedKey: string, deletedName: string) => void
}

export function CityDeleteModal({
  open,
  city,
  onClose,
  onDeleted,
}: CityDeleteModalProps) {
  const prefersReduced = useReducedMotion()
  const modalRef = useRef<HTMLDivElement | null>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)

  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const cityKey = city?.cityId ?? null
  const openSessionKey = open && cityKey ? cityKey : ''
  const [prevSessionKey, setPrevSessionKey] = useState(openSessionKey)
  if (openSessionKey !== prevSessionKey) {
    setPrevSessionKey(openSessionKey)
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
    queryKey: ['admin-city-delete-impact', cityKey],
    queryFn: () => adminApi.deleteImpact('bus_cities', cityKey!),
    enabled: open && Boolean(cityKey),
    gcTime: 0,
  })

  const { data: cityDetail } = useQuery({
    queryKey: ['admin-city-delete-detail', cityKey],
    queryFn: () => adminApi.getRecord('bus_cities', cityKey!),
    enabled: open && Boolean(cityKey),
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
    if (!cityKey || !impact?.eligibleForDelete || !password) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      const reauth = await adminApi.reauth(password, 'DELETE:bus_cities', cityKey)
      await adminApi.deleteRecord('bus_cities', cityKey, reauth.reauthToken, impact.revision)
      onDeleted(cityKey, impact.displayName || city?.cityName || cityKey)
    } catch (err) {
      if (err instanceof AdminApiError) {
        setSubmitError(err.message)
      } else {
        setSubmitError('Failed to verify password or delete city.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (typeof document === 'undefined') return null

  const linkedStops = cityDetail?.relationships?.stops ?? []
  const stopCount =
    cityDetail?.relationships?.stops !== undefined
      ? linkedStops.length
      : (city?.stopCount ?? 0)
  const cascadeLinks = (impact?.impacts ?? []).find(
    (item) => item.table === 'bus_stop_cities',
  )
  const blockingImpacts = (impact?.impacts ?? []).filter(
    (item) => item.effect === 'BLOCKS_DELETE' && item.count > 0,
  )

  return createPortal(
    <AnimatePresence>
      {open && cityKey && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="delete-city-title"
          aria-describedby="delete-city-desc"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReduced ? 0 : 0.2, ease: ADMIN_EASE }}
            onClick={() => !submitting && onClose()}
            className="fixed inset-0 bg-[#0B2341]/45 backdrop-blur-[4px]"
            aria-hidden="true"
          />

          {/* Compact Centered Modal (~480px) */}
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
            className="relative z-10 w-full max-w-[480px] rounded-2xl bg-white border border-[#E5E2DC] shadow-[0_24px_64px_rgba(0,13,33,0.22)] overflow-hidden"
          >
            <div className="p-6 space-y-4 max-h-[78vh] overflow-y-auto">
              {/* Warning Icon & Title */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-[#BA1A1A]/10 text-[#BA1A1A] flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <h2
                      id="delete-city-title"
                      className="text-[18px] font-bold text-[#000D21] leading-tight"
                    >
                      Delete city?
                    </h2>
                    <p
                      id="delete-city-desc"
                      className="text-[13px] text-[#44474E] leading-relaxed"
                    >
                      This permanently removes the canonical city record. Physical bus stops
                      and routes are never automatically deleted.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  aria-label="Close confirmation dialog"
                  className="w-8 h-8 rounded-lg border border-[#E5E2DC] text-[#44474E] hover:text-[#000D21] hover:bg-[#FBF9F5] flex items-center justify-center shrink-0 disabled:opacity-40 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Selected City Summary Card */}
              <div className="rounded-xl border border-[#E5E2DC] bg-[#FBF9F5] p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[14px] font-semibold text-[#000D21] truncate">
                    {impact?.displayName || city?.cityName || cityKey}
                  </span>
                  <span className="text-[12px] text-[#44474E] shrink-0">
                    {[city?.district, city?.state || 'West Bengal']
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <code className="font-mono text-[12px] text-[#44474E] bg-white px-2 py-0.5 rounded border border-[#E5E2DC] truncate max-w-[260px]">
                    {cityKey}
                  </code>
                  <span className="text-[12px] font-medium text-[#000D21] tabular-nums shrink-0">
                    {stopCount} {stopCount === 1 ? 'linked stop' : 'linked stops'}
                  </span>
                </div>
              </div>

              {loadingImpact && (
                <div className="rounded-xl border border-[#E5E2DC] bg-[#FBF9F5] px-4 py-4 flex items-center gap-2.5 text-[13px] text-[#44474E]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#0B2341]" />
                  <span>Analyzing stop-city mappings &amp; dependencies…</span>
                </div>
              )}

              {isImpactError && (
                <div className="rounded-xl bg-[#FFDAD6] border border-[#BA1A1A]/30 p-3 text-[13px] text-[#93000A]">
                  {impactErrObj instanceof Error
                    ? impactErrObj.message
                    : 'Unable to check city dependencies.'}
                </div>
              )}

              {impact && !loadingImpact && !impact.eligibleForDelete && (
                <div className="rounded-xl border border-[#BA1A1A]/20 bg-[#BA1A1A]/5 p-3.5 space-y-2">
                  <div className="flex items-start gap-2.5">
                    <Info className="w-4 h-4 text-[#BA1A1A] shrink-0 mt-0.5" />
                    <div className="text-[12px] text-[#000D21] leading-relaxed">
                      <p className="font-semibold text-[#BA1A1A]">
                        Deletion blocked by dependent records
                      </p>
                      <p className="text-[#44474E] mt-0.5">
                        {impact.blockReason ||
                          'Resolve dependent records first before deleting this city.'}
                      </p>
                    </div>
                  </div>
                  {blockingImpacts.length > 0 && (
                    <ul className="pl-6 space-y-1 text-[11px] text-[#44474E]">
                      {blockingImpacts.map((b) => (
                        <li key={b.table} className="flex items-center justify-between gap-2">
                          <span>{b.description || b.table}</span>
                          <span className="font-mono font-semibold text-[#BA1A1A] tabular-nums">
                            {b.count}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {impact && !loadingImpact && impact.eligibleForDelete && (
                <form
                  id="city-delete-confirm-form"
                  onSubmit={handleConfirmDelete}
                  className="space-y-3"
                >
                  {(cascadeLinks?.count ?? stopCount) > 0 && (
                    <div className="rounded-xl border border-[#A04100]/25 bg-[#FFF7F0] p-3.5 space-y-1.5">
                      <div className="flex items-start gap-2 text-[12px] text-[#341000]">
                        <Info className="w-4 h-4 text-[#A04100] shrink-0 mt-0.5" />
                        <p className="leading-relaxed">
                          <span className="font-semibold">
                            {cascadeLinks?.count ?? stopCount} stop-city mapping
                            {(cascadeLinks?.count ?? stopCount) === 1 ? '' : 's'}
                          </span>{' '}
                          will be cleanly unlinked (
                          {cascadeLinks?.description || 'stops preserved'}). Bus stop and
                          route records are never removed.
                        </p>
                      </div>
                      {linkedStops.length > 0 && (
                        <div className="pl-6 flex flex-wrap gap-1.5">
                          {linkedStops.slice(0, 6).map((st) => (
                            <span
                              key={String(st.stop_id)}
                              className="px-2 py-0.5 rounded bg-white border border-[#E5E2DC] text-[11px] text-[#000D21]"
                            >
                              {String(st.stop_name ?? st.stop_id)}
                            </span>
                          ))}
                          {linkedStops.length > 6 && (
                            <span className="text-[11px] text-[#44474E] self-center">
                              +{linkedStops.length - 6} more
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {submitError && (
                    <div className="rounded-xl bg-[#FFDAD6] border border-[#BA1A1A]/30 px-3 py-2.5 text-[12px] font-semibold text-[#93000A]">
                      {submitError}
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="delete-city-owner-password"
                      className="flex items-center gap-1.5 text-[12px] font-semibold text-[#000D21] mb-1.5"
                    >
                      <ShieldAlert className="w-3.5 h-3.5 text-[#BA1A1A]" />
                      <span>Confirm Owner Password to Delete City</span>
                    </label>
                    <div className="relative">
                      <input
                        id="delete-city-owner-password"
                        type={showPw ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter owner password…"
                        className="w-full h-10 rounded-lg border border-[#E5E2DC] bg-white pl-3 pr-10 text-[13px] focus:border-[#0B2341] focus:ring-1 focus:ring-[#0B2341] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPw((v) => !v)}
                        aria-label={showPw ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#44474E] hover:text-[#000D21] cursor-pointer"
                      >
                        {showPw ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>

            {/* Modal Footer */}
            <footer className="px-6 py-3.5 bg-[#FBF9F5]/70 border-t border-[#E5E2DC] flex items-center justify-end gap-2.5">
              <motion.button
                type="button"
                whileTap={{ scale: ADMIN_TAP_SCALE }}
                disabled={submitting}
                onClick={onClose}
                className="h-9 px-4 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] hover:bg-[#FBF9F5] disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
              >
                Cancel
              </motion.button>

              {impact && !loadingImpact && impact.eligibleForDelete ? (
                <motion.button
                  type="submit"
                  form="city-delete-confirm-form"
                  whileTap={{ scale: ADMIN_TAP_SCALE }}
                  disabled={submitting || !password}
                  className="h-9 px-4 rounded-lg bg-[#BA1A1A] text-white text-[13px] font-medium hover:bg-[#93000A] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Trash2 className="w-4 h-4" />
                  )}
                  <span>{submitting ? 'Deleting…' : 'Delete City'}</span>
                </motion.button>
              ) : (
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="h-9 px-4 rounded-lg bg-[#BA1A1A] text-white text-[13px] font-medium opacity-50 cursor-not-allowed inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete City</span>
                </button>
              )}
            </footer>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
