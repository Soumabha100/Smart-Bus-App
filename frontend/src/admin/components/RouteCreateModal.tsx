import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { AlertCircle, ArrowRight, Loader2, Waypoints, X } from 'lucide-react'
import { adminApi, AdminApiError } from '../api/adminApi'
import { getFocusableElements } from '../utils/modalFocus'
import {
  ADMIN_DRAWER_SPRING,
  ADMIN_EASE,
  ADMIN_EXIT_EASE,
  ADMIN_TAP_SCALE,
} from './adminMotionConfig'

const createRouteSchema = z.object({
  routeId: z
    .string()
    .trim()
    .max(80, 'Route ID cannot exceed 80 characters.')
    .regex(/^[A-Za-z0-9_-]*$/, 'Use only letters, numbers, underscores, or hyphens.'),
  publicRouteNumber: z
    .string()
    .trim()
    .min(1, 'Public route number is required.')
    .max(60, 'Route number cannot exceed 60 characters.'),
  direction: z.enum(['UP', 'DOWN', 'CIRCULAR']),
  serviceCategory: z.string().trim().min(1, 'Service category is required.').max(80),
  originStopId: z.string().trim().min(1, 'Please select an origin stop.'),
  destinationStopId: z.string().trim().min(1, 'Please select a destination stop.'),
  viaSummary: z.string().trim().max(400),
})

type CreateRouteValues = z.infer<typeof createRouteSchema>

interface RouteCreateModalProps {
  open: boolean
  onClose: () => void
  onCreated: (routeKey: string, routeNumber: string) => void
}

export function RouteCreateModal({ open, onClose, onCreated }: RouteCreateModalProps) {
  const prefersReduced = useReducedMotion()
  const modalRef = useRef<HTMLDivElement | null>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const [serverError, setServerError] = useState<string | null>(null)
  const [stopSearch, setStopSearch] = useState('')

  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setServerError(null)
      setStopSearch('')
    }
  }

  const { data: stopsData } = useQuery({
    queryKey: ['admin-stops-for-route-create', stopSearch],
    queryFn: () => adminApi.listResource('bus_stops', { q: stopSearch, size: 50 }),
    enabled: open,
  })

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateRouteValues>({
    resolver: zodResolver(createRouteSchema),
    defaultValues: {
      routeId: '',
      publicRouteNumber: '',
      direction: 'UP',
      serviceCategory: 'Express',
      originStopId: '',
      destinationStopId: '',
      viaSummary: '',
    },
  })

  useEffect(() => {
    if (!open) return
    previousFocusRef.current = document.activeElement as HTMLElement | null
    const focusTimer = window.setTimeout(() => {
      const focusables = getFocusableElements(modalRef.current)
      focusables[0]?.focus()
    }, 50)

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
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
  }, [open, isSubmitting, onClose])

  const onSubmit = async (values: CreateRouteValues) => {
    setServerError(null)
    try {
      const created = await adminApi.createRecord('bus_routes', {
        route_id: values.routeId.trim().toUpperCase(),
        public_route_number: values.publicRouteNumber.trim(),
        direction: values.direction,
        service_category: values.serviceCategory.trim(),
        origin_stop_id: values.originStopId,
        destination_stop_id: values.destinationStopId,
        via_summary: values.viaSummary.trim(),
        verification_status: 'VERIFIED',
      })
      reset()
      onCreated(created.key, values.publicRouteNumber.trim())
    } catch (error) {
      if (error instanceof AdminApiError) {
        setServerError(error.message)
      } else {
        setServerError(error instanceof Error ? error.message : 'Unable to create route.')
      }
    }
  }

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-route-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: ADMIN_EASE }}
            onClick={() => {
              if (!isSubmitting) onClose()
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
            className="relative z-10 w-full max-w-[640px] max-h-[88vh] rounded-[18px] bg-white border border-[#E5E2DC] shadow-2xl flex flex-col overflow-hidden"
          >
            <header className="px-6 py-4 border-b border-[#E5E2DC] bg-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[#F5F3EF] border border-[#E5E2DC] text-[#0B2341] inline-flex items-center justify-center shrink-0">
                  <Waypoints className="w-4 h-4" />
                </span>
                <div>
                  <h2 id="create-route-title" className="text-[17px] font-bold text-[#000D21]">
                    Create Directional Route
                  </h2>
                  <p className="text-[12px] text-[#44474E]">
                    Define route identity and termini, then sequence stops immediately.
                  </p>
                </div>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: ADMIN_TAP_SCALE }}
                onClick={onClose}
                disabled={isSubmitting}
                aria-label="Close modal"
                className="w-8 h-8 rounded-lg border border-[#E5E2DC] text-[#44474E] hover:text-[#000D21] hover:bg-[#FBF9F5] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </motion.button>
            </header>

            <form
              id="create-route-form"
              onSubmit={handleSubmit(onSubmit)}
              className="flex-1 overflow-y-auto px-6 py-5 space-y-4 admin-table-scroll"
              noValidate
            >
              {serverError && (
                <div
                  role="alert"
                  className="rounded-xl bg-[#FFDAD6] border border-[#BA1A1A]/35 px-3.5 py-2.5 text-[13px] font-medium text-[#93000A] flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{serverError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cr-route-id" className="block text-[12px] font-semibold text-[#000D21] mb-1.5">
                    Route ID <span className="text-[11px] font-normal text-[#44474E]">(auto if blank)</span>
                  </label>
                  <input
                    id="cr-route-id"
                    type="text"
                    placeholder="e.g. RTE_WBTC_3C1_UP"
                    {...register('routeId')}
                    className="w-full h-10 rounded-lg border border-[#E5E2DC] px-3 text-[13px] font-mono text-[#000D21] focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15 focus:outline-none"
                  />
                  {errors.routeId?.message && (
                    <p className="text-[11px] font-medium text-[#BA1A1A] mt-1">{errors.routeId.message}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="cr-route-num" className="block text-[12px] font-semibold text-[#000D21] mb-1.5">
                    Public Route Number <span className="text-[#BA1A1A]">*</span>
                  </label>
                  <input
                    id="cr-route-num"
                    type="text"
                    placeholder="e.g. 3C/1 or AC-12"
                    {...register('publicRouteNumber')}
                    className="w-full h-10 rounded-lg border border-[#E5E2DC] px-3 text-[13px] font-semibold text-[#000D21] focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15 focus:outline-none"
                  />
                  {errors.publicRouteNumber?.message && (
                    <p className="text-[11px] font-medium text-[#BA1A1A] mt-1">
                      {errors.publicRouteNumber.message}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="cr-dir" className="block text-[12px] font-semibold text-[#000D21] mb-1.5">
                    Direction
                  </label>
                  <select
                    id="cr-dir"
                    {...register('direction')}
                    className="w-full h-10 rounded-lg border border-[#E5E2DC] bg-white px-3 text-[13px] font-medium text-[#000D21] focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15 focus:outline-none"
                  >
                    <option value="UP">UP (Outbound)</option>
                    <option value="DOWN">DOWN (Return)</option>
                    <option value="CIRCULAR">CIRCULAR (Bidirectional ⇄ Both Ways)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="cr-cat" className="block text-[12px] font-semibold text-[#000D21] mb-1.5">
                    Service Category <span className="text-[#BA1A1A]">*</span>
                  </label>
                  <input
                    id="cr-cat"
                    type="text"
                    placeholder="e.g. Express, Blue-Yellow"
                    {...register('serviceCategory')}
                    className="w-full h-10 rounded-lg border border-[#E5E2DC] px-3 text-[13px] text-[#000D21] focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15 focus:outline-none"
                  />
                  {errors.serviceCategory?.message && (
                    <p className="text-[11px] font-medium text-[#BA1A1A] mt-1">
                      {errors.serviceCategory.message}
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[#E5E2DC] bg-[#FBF9F5]/70 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-[#000D21]">Termini Stops</span>
                  <input
                    type="search"
                    value={stopSearch}
                    onChange={(e) => setStopSearch(e.target.value)}
                    placeholder="Filter stop list…"
                    aria-label="Filter stop list"
                    className="h-8 w-48 rounded-lg border border-[#E5E2DC] bg-white px-2.5 text-[12px] text-[#000D21] focus:border-[#0B2341] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="cr-origin" className="block text-[12px] font-medium text-[#44474E] mb-1">
                      Source Stop <span className="text-[#BA1A1A]">*</span>
                    </label>
                    <select
                      id="cr-origin"
                      {...register('originStopId')}
                      className="w-full h-10 rounded-lg border border-[#E5E2DC] bg-white px-2.5 text-[13px] text-[#000D21] focus:border-[#0B2341] focus:outline-none"
                    >
                      <option value="">Select origin stop…</option>
                      {(stopsData?.items ?? []).map((st) => (
                        <option key={String(st.stop_id)} value={String(st.stop_id)}>
                          {String(st.stop_name)} ({String(st.district ?? '')})
                        </option>
                      ))}
                    </select>
                    {errors.originStopId?.message && (
                      <p className="text-[11px] font-medium text-[#BA1A1A] mt-1">
                        {errors.originStopId.message}
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="cr-dest" className="block text-[12px] font-medium text-[#44474E] mb-1">
                      Destination Stop <span className="text-[#BA1A1A]">*</span>
                    </label>
                    <select
                      id="cr-dest"
                      {...register('destinationStopId')}
                      className="w-full h-10 rounded-lg border border-[#E5E2DC] bg-white px-2.5 text-[13px] text-[#000D21] focus:border-[#0B2341] focus:outline-none"
                    >
                      <option value="">Select destination stop…</option>
                      {(stopsData?.items ?? []).map((st) => (
                        <option key={String(st.stop_id)} value={String(st.stop_id)}>
                          {String(st.stop_name)} ({String(st.district ?? '')})
                        </option>
                      ))}
                    </select>
                    {errors.destinationStopId?.message && (
                      <p className="text-[11px] font-medium text-[#BA1A1A] mt-1">
                        {errors.destinationStopId.message}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="cr-via" className="block text-[12px] font-semibold text-[#000D21] mb-1.5">
                  Via Summary <span className="text-[11px] font-normal text-[#44474E]">(optional)</span>
                </label>
                <textarea
                  id="cr-via"
                  rows={2}
                  placeholder="Major intermediate corridors (e.g. Esplanade - Sealdah - Ultadanga)"
                  {...register('viaSummary')}
                  className="w-full rounded-lg border border-[#E5E2DC] p-3 text-[13px] text-[#000D21] focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15 focus:outline-none resize-none"
                />
              </div>
            </form>

            <footer className="px-6 py-3.5 border-t border-[#E5E2DC] bg-[#FBF9F5] flex items-center justify-end gap-2.5 shrink-0">
              <motion.button
                type="button"
                whileTap={{ scale: ADMIN_TAP_SCALE }}
                onClick={onClose}
                disabled={isSubmitting}
                className="h-9 px-4 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] hover:bg-[#F5F3EF] cursor-pointer"
              >
                Cancel
              </motion.button>
              <motion.button
                type="submit"
                form="create-route-form"
                whileTap={{ scale: ADMIN_TAP_SCALE }}
                disabled={isSubmitting}
                className="h-9 px-4 rounded-lg bg-[#0B2341] text-white text-[13px] font-medium hover:bg-[#0D284B] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ArrowRight className="w-3.5 h-3.5 text-[#FC7728]" />
                )}
                <span>{isSubmitting ? 'Creating…' : 'Create & Sequence Stops'}</span>
              </motion.button>
            </footer>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
