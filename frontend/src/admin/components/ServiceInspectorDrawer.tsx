import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { AlertCircle, Check, Copy, Edit3, X } from 'lucide-react'
import { adminApi } from '../api/adminApi'
import { useAdminAuth } from '../auth/adminAuthHook'
import { copyToClipboard } from '../utils/copyToClipboard'
import { ADMIN_DRAWER_SPRING, ADMIN_EASE, ADMIN_TAP_SCALE } from './adminMotionConfig'

export interface ServiceRowSummary {
  routeId: string
  publishedBusName?: string | null
  publicRouteNumber?: string | null
  originStopName?: string | null
  destinationStopName?: string | null
  operatorName?: string | null
  serviceType?: string | null
  direction?: string | null
}

export function ServiceStatusBadge({
  status,
  showRaw = false,
}: {
  status?: unknown
  showRaw?: boolean
}) {
  const raw = status === null || status === undefined || status === '' ? '' : String(status)
  const norm = raw.trim().toUpperCase()

  let label = raw || '—'
  let tone = 'bg-[#F3F1EC] text-[#44474E] border border-[#E5E2DC]'

  if (norm === 'VERIFIED' || norm === 'ACTIVE') {
    label = norm === 'VERIFIED' ? 'Verified' : 'Active'
    tone = 'bg-[#DCFCE7] text-[#15803D]'
  } else if (norm === 'PARTIAL' || norm === 'DRAFT') {
    label = norm === 'PARTIAL' ? 'Partial' : 'Draft'
    tone = 'bg-[#FEF3C7] text-[#92400E]'
  } else if (norm === 'DIRECTORY_ONLY') {
    label = 'Directory only'
    tone = 'bg-[#F3F1EC] text-[#44474E] border border-[#E5E2DC]'
  } else if (norm === 'UNVERIFIED') {
    label = 'Unverified'
    tone = 'bg-[#FFDBCB]/70 text-[#A04100]'
  }

  return (
    <span className="inline-flex items-center gap-1.5 flex-wrap">
      <span
        className={`inline-flex items-center whitespace-nowrap px-2 py-0.5 rounded-md text-[11px] font-medium ${tone}`}
      >
        {label}
      </span>
      {showRaw && raw && (
        <span className="font-mono text-[11px] text-[#44474E]">{raw}</span>
      )}
    </span>
  )
}

function formatText(val: unknown): string {
  if (val === null || val === undefined || val === '') return '—'
  return String(val)
}

function formatBool(val: unknown): string {
  if (val === null || val === undefined || val === '') return '—'
  if (typeof val === 'boolean') return val ? 'Yes' : 'No'
  const lower = String(val).trim().toLowerCase()
  if (lower === 'true' || lower === '1' || lower === 'yes') return 'Yes'
  if (lower === 'false' || lower === '0' || lower === 'no') return 'No'
  return String(val)
}

function formatCurrency(val: unknown): string {
  if (val === null || val === undefined || val === '') return '—'
  const num = Number(val)
  if (Number.isNaN(num)) return String(val)
  return `₹${num.toLocaleString('en-IN')}`
}

function formatNumberUnit(val: unknown, unit: string): string {
  if (val === null || val === undefined || val === '') return '—'
  const num = Number(val)
  if (Number.isNaN(num)) return `${String(val)} ${unit}`
  return `${num.toLocaleString('en-IN')} ${unit}`
}

function formatTimestamp(val: unknown): string {
  if (val === null || val === undefined || val === '') return '—'
  const raw = String(val)
  const parsed = Date.parse(raw)
  if (Number.isNaN(parsed)) return raw
  return new Date(parsed).toLocaleString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function InspectorTableSection({
  title,
  index,
  rows,
}: {
  title: string
  index: number
  rows: Array<{ label: string; value: ReactNode; mono?: boolean }>
}) {
  const prefersReduced = useReducedMotion()
  return (
    <motion.section
      initial={prefersReduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay: Math.min(index, 8) * 0.035, ease: ADMIN_EASE }}
      className="space-y-1.5"
    >
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#44474E]">{title}</h3>
      <div className="border border-[#E5E2DC] rounded-xl overflow-hidden bg-white">
        <table className="w-full text-left border-collapse text-[13px]">
          <tbody className="divide-y divide-[#E5E2DC]/80">
            {rows.map((row) => (
              <tr key={row.label}>
                <th
                  scope="row"
                  className="py-2 px-3.5 w-[40%] bg-[#FAF8F4]/80 font-medium text-[#44474E] align-top"
                >
                  {row.label}
                </th>
                <td
                  className={`py-2 px-3.5 text-[#000D21] align-top break-words ${
                    row.mono ? 'font-mono text-[12px]' : 'tabular-nums'
                  }`}
                >
                  {row.value}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </motion.section>
  )
}

export function ServiceInspectorDrawer({
  routeId,
  rowSummary,
  onClose,
}: {
  routeId: string | null
  rowSummary: ServiceRowSummary | null
  onClose: () => void
}) {
  const navigate = useNavigate()
  const { user } = useAdminAuth()
  const prefersReduced = useReducedMotion()
  const closeBtnRef = useRef<HTMLButtonElement | null>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const [copied, setCopied] = useState(false)

  const {
    data: serviceRecord,
    isLoading: loadingService,
    isError: errorService,
    error: serviceErr,
    refetch: refetchService,
  } = useQuery({
    queryKey: ['admin-service-detail', routeId],
    queryFn: () => adminApi.getRecord('bus_services', routeId!),
    enabled: Boolean(routeId),
  })

  const { data: routeRecord } = useQuery({
    queryKey: ['admin-service-detail-route', routeId],
    queryFn: () => adminApi.getRecord('bus_routes', routeId!),
    enabled: Boolean(routeId),
  })

  const { data: customFieldDefs } = useQuery({
    queryKey: ['admin-custom-fields', 'bus_services'],
    queryFn: () => adminApi.listCustomFields('bus_services'),
    enabled: Boolean(routeId),
    staleTime: 60_000,
  })

  // Capture opener focus and restore on close; wire Escape key
  useEffect(() => {
    if (!routeId) return
    previousFocusRef.current = document.activeElement as HTMLElement | null
    const focusTimer = window.setTimeout(() => closeBtnRef.current?.focus(), 40)

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)

    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', onKeyDown)
      previousFocusRef.current?.focus?.()
    }
  }, [routeId, onClose])

  const handleCopyId = async () => {
    if (!routeId) return
    if (await copyToClipboard(routeId)) {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    }
  }

  const svc = serviceRecord?.data ?? {}
  const relOperator = serviceRecord?.relationships?.operator?.[0] ?? {}
  const relRoute = serviceRecord?.relationships?.route?.[0] ?? {}
  const rte = routeRecord?.data ?? {}
  const stops = serviceRecord?.relationships?.stops ?? []
  const oppositeDirections = routeRecord?.relationships?.oppositeDirections ?? []

  const busTitle =
    formatText(svc.published_bus_name) !== '—'
      ? formatText(svc.published_bus_name)
      : formatText(rowSummary?.publishedBusName)

  const originStopName =
    rowSummary?.originStopName ||
    (stops.length > 0 ? formatText(stops[0]?.stop_name) : null) ||
    formatText(relRoute.origin_stop_id ?? rte.origin_stop_id)
  const destStopName =
    rowSummary?.destinationStopName ||
    (stops.length > 0 ? formatText(stops[stops.length - 1]?.stop_name) : null) ||
    formatText(relRoute.destination_stop_id ?? rte.destination_stop_id)

  const corridorDisplay =
    originStopName !== '—' && destStopName !== '—'
      ? `${originStopName} → ${destStopName}`
      : '—'

  const scheduleWindow =
    svc.first_departure !== undefined &&
    svc.first_departure !== null &&
    svc.first_departure !== '' &&
    svc.last_departure !== undefined &&
    svc.last_departure !== null &&
    svc.last_departure !== ''
      ? `${String(svc.first_departure)} – ${String(svc.last_departure)}`
      : '—'

  const customValues = serviceRecord?.customValues ?? {}
  const customEntries = Object.entries(customValues)
  const defByKey = new Map((customFieldDefs ?? []).map((d) => [d.fieldKey, d]))

  const canEdit = user?.role === 'OWNER' || user?.role === 'EDITOR'

  return (
    <AnimatePresence>
      {routeId && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="drawer-service-title"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: ADMIN_EASE }}
            onClick={onClose}
            className="fixed inset-0 bg-[#000D21]/30 backdrop-blur-[1px]"
            aria-hidden="true"
          />

          {/* Slide-over 640px Drawer */}
          <motion.aside
            initial={prefersReduced ? false : { x: '100%' }}
            animate={{ x: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { x: '100%' }}
            transition={prefersReduced ? { duration: 0 } : ADMIN_DRAWER_SPRING}
            className="relative z-10 w-full md:w-[640px] bg-white border-l border-[#E5E2DC] shadow-2xl flex flex-col h-full"
          >
            {/* Sticky Header */}
            <header className="sticky top-0 z-10 bg-white border-b border-[#E5E2DC] px-5 py-4 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    id="drawer-service-title"
                    className="text-[18px] font-bold text-[#000D21] leading-tight truncate"
                  >
                    {busTitle !== '—' ? busTitle : 'Service Inspector'}
                  </h2>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#F3F1EC] text-[#44474E] border border-[#E5E2DC]">
                    Read only
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <code className="text-[12px] font-mono text-[#44474E] bg-[#FBF9F5] px-2 py-0.5 rounded border border-[#E5E2DC] break-all">
                    {routeId}
                  </code>
                  <motion.button
                    type="button"
                    whileTap={{ scale: ADMIN_TAP_SCALE }}
                    onClick={() => void handleCopyId()}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[12px] font-medium text-[#0B2341] hover:bg-[#FBF9F5] border border-transparent hover:border-[#E5E2DC] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      {copied ? (
                        <motion.span
                          key="copied"
                          initial={{ opacity: 0, scale: 0.9 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.9 }}
                          transition={{ duration: 0.14 }}
                          className="inline-flex items-center gap-1 text-[#15803D] font-semibold"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Copied
                        </motion.span>
                      ) : (
                        <motion.span
                          key="copy"
                          initial={{ opacity: 0, scale: 0.9 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.9 }}
                          transition={{ duration: 0.14 }}
                          className="inline-flex items-center gap-1"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Copy ID
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </motion.button>
                </div>
              </div>

              <motion.button
                ref={closeBtnRef}
                type="button"
                whileTap={{ scale: ADMIN_TAP_SCALE }}
                onClick={onClose}
                aria-label="Close service details"
                className="w-8 h-8 rounded-lg border border-[#E5E2DC] text-[#44474E] hover:text-[#000D21] hover:bg-[#FBF9F5] flex items-center justify-center shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
              >
                <X className="w-4 h-4" />
              </motion.button>
            </header>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 admin-table-scroll">
              {loadingService && (
                <div className="space-y-4" aria-busy="true" aria-label="Loading service record">
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <div key={idx} className="space-y-1.5">
                      <div className="h-3.5 w-32 bg-[#EFECE6] rounded animate-pulse" />
                      <div className="h-32 rounded-xl border border-[#E5E2DC] bg-[#FAF8F4]/50 animate-pulse" />
                    </div>
                  ))}
                </div>
              )}

              {errorService && !loadingService && (
                <div className="rounded-xl bg-[#FFDAD6] border border-[#BA1A1A]/35 p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[13px] text-[#93000A]">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>
                      {serviceErr instanceof Error
                        ? serviceErr.message
                        : 'Failed to load full service record.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void refetchService()}
                    className="px-3 py-1.5 rounded-lg bg-white text-xs font-semibold text-[#93000A] border border-[#BA1A1A]/30 cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              )}

              {!loadingService && !errorService && serviceRecord && (
                <>
                  {/* 1. Basic Service Information */}
                  <InspectorTableSection
                    title="Basic Service Information"
                    index={0}
                    rows={[
                      { label: 'Service ID', value: formatText(svc.route_id ?? routeId), mono: true },
                      {
                        label: 'Route Code',
                        value: formatText(
                          relRoute.public_route_number ??
                            rte.public_route_number ??
                            rowSummary?.publicRouteNumber,
                        ),
                      },
                      { label: 'Published Name', value: formatText(svc.published_bus_name) },
                      { label: 'Catalog Source', value: formatText(svc.source_id ?? rte.source_id), mono: true },
                      {
                        label: 'Verification Status',
                        value: <ServiceStatusBadge status={svc.verification_status} showRaw />,
                      },
                      { label: 'Record Revision', value: `v${serviceRecord.revision}`, mono: true },
                      { label: 'Created At', value: formatTimestamp(svc.created_at) },
                    ]}
                  />

                  {/* 2. Operator Details */}
                  <InspectorTableSection
                    title="Operator Details"
                    index={1}
                    rows={[
                      {
                        label: 'Operator Name',
                        value: formatText(relOperator.operator_name ?? rowSummary?.operatorName),
                      },
                      {
                        label: 'Operator ID',
                        value: formatText(relOperator.operator_id ?? svc.operator_id),
                        mono: true,
                      },
                      {
                        label: 'Service Type',
                        value: formatText(relOperator.service_type ?? rowSummary?.serviceType),
                      },
                    ]}
                  />

                  {/* 3. Route and Corridor */}
                  <InspectorTableSection
                    title="Route and Corridor"
                    index={2}
                    rows={[
                      {
                        label: 'Origin Stop',
                        value:
                          originStopName !== '—' && (relRoute.origin_stop_id ?? rte.origin_stop_id)
                            ? `${originStopName} (${String(relRoute.origin_stop_id ?? rte.origin_stop_id)})`
                            : originStopName,
                      },
                      {
                        label: 'Destination Stop',
                        value:
                          destStopName !== '—' &&
                          (relRoute.destination_stop_id ?? rte.destination_stop_id)
                            ? `${destStopName} (${String(relRoute.destination_stop_id ?? rte.destination_stop_id)})`
                            : destStopName,
                      },
                      { label: 'Corridor', value: corridorDisplay },
                      {
                        label: 'Direction',
                        value: formatText(
                          relRoute.direction ?? rte.direction ?? rowSummary?.direction,
                        ),
                      },
                      {
                        label: 'Service Category',
                        value: formatText(relRoute.service_category ?? rte.service_category),
                      },
                      {
                        label: 'Via Summary',
                        value: formatText(relRoute.via_summary ?? rte.via_summary),
                      },
                      {
                        label: 'Route Status',
                        value: (
                          <ServiceStatusBadge
                            status={relRoute.verification_status ?? rte.verification_status}
                            showRaw
                          />
                        ),
                      },
                      {
                        label: 'Opposite Directions',
                        value:
                          oppositeDirections.length > 0
                            ? oppositeDirections
                                .map((d) => `${String(d.direction ?? '')} (${String(d.route_id ?? '')})`)
                                .join(', ')
                            : '—',
                      },
                    ]}
                  />

                  {/* 4. Coach and Seating Information */}
                  <InspectorTableSection
                    title="Coach and Seating Information"
                    index={3}
                    rows={[
                      { label: 'Coach Type', value: formatText(svc.coach_type) },
                      { label: 'Air Conditioning', value: formatBool(svc.is_ac) },
                      { label: 'Seating Layout', value: formatText(svc.seat_type) },
                    ]}
                  />

                  {/* 5. Fare and Pricing */}
                  <InspectorTableSection
                    title="Fare and Pricing"
                    index={4}
                    rows={[
                      { label: 'Minimum Fare', value: formatCurrency(svc.min_fare_inr) },
                    ]}
                  />

                  {/* 6. Schedule and Frequency */}
                  <InspectorTableSection
                    title="Schedule and Frequency"
                    index={5}
                    rows={[
                      { label: 'Calendar ID', value: formatText(svc.calendar_id), mono: true },
                      { label: 'First Departure', value: formatText(svc.first_departure) },
                      { label: 'Last Departure', value: formatText(svc.last_departure) },
                      { label: 'Schedule Window', value: scheduleWindow },
                      {
                        label: 'Frequency',
                        value: formatNumberUnit(svc.frequency_min_minutes, 'min'),
                      },
                      {
                        label: 'Typical Duration',
                        value: formatNumberUnit(svc.typical_duration_minutes, 'min'),
                      },
                    ]}
                  />

                  {/* 7. Ordered Route Stops */}
                  <motion.section
                    initial={prefersReduced ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.24, delay: 0.21, ease: ADMIN_EASE }}
                    className="space-y-1.5"
                  >
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#44474E]">
                      Ordered Route Stops ({stops.length})
                    </h3>
                    {stops.length === 0 ? (
                      <div className="border border-[#E5E2DC] rounded-xl px-4 py-5 text-center text-[13px] text-[#44474E] bg-[#FBF9F5]/60">
                        No ordered stops have been added to this route yet.
                      </div>
                    ) : (
                      <div className="border border-[#E5E2DC] rounded-xl overflow-hidden bg-white">
                        <table className="w-full text-left border-collapse text-[12px]">
                          <thead className="bg-[#FAF8F4] border-b border-[#E5E2DC] text-[#44474E] uppercase tracking-wider text-[11px]">
                            <tr>
                              <th className="py-2 px-3 w-12">Seq</th>
                              <th className="py-2 px-3">Stop Name &amp; ID</th>
                              <th className="py-2 px-3 w-20 text-center">Pickup</th>
                              <th className="py-2 px-3 w-20 text-center">Drop-off</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E5E2DC]/80">
                            {stops.map((st) => {
                              const pickup = Boolean(st.pickup_allowed)
                              const dropoff = Boolean(st.dropoff_allowed)
                              const locParts = [st.locality, st.district]
                                .filter((p) => p !== null && p !== undefined && String(p).trim() !== '')
                                .map(String)
                              return (
                                <tr key={`${String(st.stop_sequence)}-${String(st.stop_id)}`}>
                                  <td className="py-2 px-3 font-semibold text-[#0B2341] tabular-nums align-top">
                                    #{formatText(st.stop_sequence)}
                                  </td>
                                  <td className="py-2 px-3 align-top">
                                    <div className="font-medium text-[#000D21]">
                                      {formatText(st.stop_name)}
                                    </div>
                                    <div className="font-mono text-[11px] text-[#44474E]">
                                      {formatText(st.stop_id)}
                                      {locParts.length > 0 ? ` · ${locParts.join(', ')}` : ''}
                                    </div>
                                  </td>
                                  <td className="py-2 px-3 text-center align-top">
                                    <span
                                      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium ${
                                        pickup
                                          ? 'bg-[#DCFCE7] text-[#15803D]'
                                          : 'bg-[#F3F1EC] text-[#44474E]'
                                      }`}
                                    >
                                      {formatBool(st.pickup_allowed)}
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 text-center align-top">
                                    <span
                                      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium ${
                                        dropoff
                                          ? 'bg-[#DCFCE7] text-[#15803D]'
                                          : 'bg-[#F3F1EC] text-[#44474E]'
                                      }`}
                                    >
                                      {formatBool(st.dropoff_allowed)}
                                    </span>
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </motion.section>

                  {/* 8. Custom Fields and Additional Metadata */}
                  <InspectorTableSection
                    title={`Custom Fields and Additional Metadata (${customEntries.length})`}
                    index={7}
                    rows={[
                      {
                        label: 'Defined Custom Values',
                        value: customEntries.length,
                      },
                      ...(customEntries.length === 0
                        ? [
                            {
                              label: 'Custom Fields',
                              value: 'No custom field values recorded for this service.',
                            },
                          ]
                        : customEntries.map(([key, val]) => {
                            const def = defByKey.get(key)
                            const formatted =
                              typeof val === 'boolean' ? formatBool(val) : formatText(val)
                            return {
                              label: def ? `${def.label} (${key})` : key,
                              value: formatted,
                              mono: !def,
                            }
                          })),
                    ]}
                  />
                </>
              )}
            </div>

            {/* Sticky Footer */}
            <footer className="sticky bottom-0 z-10 bg-white border-t border-[#E5E2DC] px-5 py-3 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <Link
                to={`/admin/routes/${encodeURIComponent(routeId)}`}
                className="text-[13px] font-medium text-[#0B2341] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] rounded px-1 py-1"
              >
                Open Route Editor
              </Link>

              <div className="flex items-center gap-2">
                {canEdit && (
                  <>
                    <motion.button
                      type="button"
                      whileTap={{ scale: ADMIN_TAP_SCALE }}
                      onClick={() =>
                        navigate(`/admin/services/new?duplicate=${encodeURIComponent(routeId)}`)
                      }
                      className="h-9 px-3 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] hover:bg-[#FBF9F5] inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                    >
                      Duplicate
                    </motion.button>
                    <motion.button
                      type="button"
                      whileTap={{ scale: ADMIN_TAP_SCALE }}
                      onClick={() =>
                        navigate(`/admin/services/${encodeURIComponent(routeId)}/edit`)
                      }
                      className="h-9 px-4 rounded-lg bg-[#0B2341] text-white text-[13px] font-medium hover:bg-[#0B2341]/92 inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] focus-visible:ring-offset-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit in Composer</span>
                    </motion.button>
                  </>
                )}
              </div>
            </footer>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
}
