import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import {
  AlertCircle,
  Building2,
  BusFront,
  History,
  MapPin,
  Waypoints,
} from 'lucide-react'
import { adminApi } from '../api/adminApi'
import { AdminShell } from '../components/AdminShell'
import { AnimatedCounter } from '../components/AdminMotionPrimitives'
import {
  ADMIN_CARD_STAGGER_DELAY,
  ADMIN_EASE,
  ADMIN_PAGE_VARIANTS,
  ADMIN_TAP_SCALE,
} from '../components/adminMotionConfig'
import { AiCatalogIngestionPanel } from '../components/AiCatalogIngestionPanel'

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso)
  if (Number.isNaN(ts)) return iso
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  return new Date(ts).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
  })
}

export function AdminOverviewPage() {
  const navigate = useNavigate()
  const prefersReduced = useReducedMotion()

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => adminApi.getOverview(),
  })

  const primaryCards = data
    ? [
        {
          label: 'Bus Services',
          count: data.counts.services,
          to: '/admin/services',
          icon: BusFront,
        },
        {
          label: 'Operators',
          count: data.counts.operators,
          to: '/admin/operators',
          icon: Building2,
        },
        {
          label: 'Directional Routes',
          count: data.counts.routes,
          to: '/admin/routes',
          icon: Waypoints,
        },
        {
          label: 'Bus Stops',
          count: data.counts.stops,
          to: '/admin/stops',
          icon: MapPin,
        },
      ]
    : []

  const secondaryMetrics = data
    ? [
        { label: 'Cities', count: data.counts.cities, to: '/admin/cities' },
        {
          label: 'Stop Links',
          count: data.counts.stopCityMappings,
          to: '/admin/tables/bus_stop_cities',
        },
        {
          label: 'Route Stop Visits',
          count: data.counts.routeStops,
          to: '/admin/tables/bus_route_stops',
        },
      ]
    : []

  const totalRoutes = data?.counts.routes ?? 0
  const totalStops = data?.counts.stops ?? 0
  const unmappedStops = data?.counts.unmappedStops ?? 0
  const routesWithoutStops = data?.counts.routesWithoutStops ?? 0
  const directoryOnlyRoutes = data?.counts.directoryOnlyRoutes ?? 0

  const mappedStops = Math.max(0, totalStops - unmappedStops)
  const sequencedRoutes = Math.max(0, totalRoutes - routesWithoutStops)
  const commercialRoutes = Math.max(0, totalRoutes - directoryOnlyRoutes)

  const stopMapPct = totalStops > 0 ? Math.round((mappedStops / totalStops) * 100) : 0
  const routeSeqPct = totalRoutes > 0 ? Math.round((sequencedRoutes / totalRoutes) * 100) : 0
  const serviceBackPct = totalRoutes > 0 ? Math.round((commercialRoutes / totalRoutes) * 100) : 0
  const overallHealth = Math.round((stopMapPct + routeSeqPct + serviceBackPct) / 3)

  const completenessRows = data
    ? [
        {
          count: unmappedStops,
          title: 'stops without a city',
          cta: 'Map stops →',
          to: '/admin/stops?unmapped=true',
          pct: stopMapPct,
          progressLabel: `${mappedStops.toLocaleString('en-IN')} of ${totalStops.toLocaleString('en-IN')} mapped · ${stopMapPct}%`,
        },
        {
          count: routesWithoutStops,
          title: 'routes missing stop order',
          cta: 'Sequence stops →',
          to: '/admin/checks',
          pct: routeSeqPct,
          progressLabel: `${sequencedRoutes.toLocaleString('en-IN')} of ${totalRoutes.toLocaleString('en-IN')} sequenced · ${routeSeqPct}%`,
        },
        {
          count: directoryOnlyRoutes,
          title: 'routes without active service',
          cta: 'Inspect routes →',
          to: '/admin/checks',
          pct: serviceBackPct,
          progressLabel: `${commercialRoutes.toLocaleString('en-IN')} of ${totalRoutes.toLocaleString('en-IN')} covered · ${serviceBackPct}%`,
        },
      ]
    : []

  const ringRadius = 15
  const ringCircumference = 2 * Math.PI * ringRadius
  const ringOffset = ringCircumference - (overallHealth / 100) * ringCircumference

  return (
    <AdminShell breadcrumb="Overview">
      <motion.div
        variants={ADMIN_PAGE_VARIANTS}
        initial={prefersReduced ? false : 'hidden'}
        animate="visible"
        className="space-y-4"
      >
        {/* Page Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[24px] sm:text-[28px] leading-[1.2] font-bold tracking-tight text-[#000D21]">
            West Bengal Catalog Overview
          </h1>

          <div className="flex flex-wrap items-center gap-2">
            <motion.button
              type="button"
              whileTap={{ scale: ADMIN_TAP_SCALE }}
              onClick={() => navigate('/admin/activity')}
              className="h-9 px-3.5 rounded-lg border border-[#E5E2DC] bg-white text-[13px] sm:text-[14px] font-medium text-[#000D21] hover:bg-[#FBF9F5] inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
            >
              <History className="w-[17px] h-[17px] text-[#44474E]" strokeWidth={1.75} />
              <span>Audit Logs</span>
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: ADMIN_TAP_SCALE }}
              onClick={() => navigate('/admin/stops?new=1')}
              className="h-9 px-3.5 rounded-lg border border-[#E5E2DC] bg-white text-[13px] sm:text-[14px] font-medium text-[#000D21] hover:bg-[#FBF9F5] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
            >
              + Add Stop
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: ADMIN_TAP_SCALE }}
              onClick={() => navigate('/admin/routes?new=1')}
              className="h-9 px-3.5 rounded-lg border border-[#E5E2DC] bg-white text-[13px] sm:text-[14px] font-medium text-[#000D21] hover:bg-[#FBF9F5] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
            >
              + Add Route
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: ADMIN_TAP_SCALE }}
              onClick={() => navigate('/admin/services/new')}
              className="h-9 px-4 rounded-lg bg-[#0B2341] text-white text-[13px] sm:text-[14px] font-medium hover:bg-[#0B2341]/92 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] focus-visible:ring-offset-1"
            >
              + Add Bus
            </motion.button>
          </div>
        </div>

        {/* Loading Skeletons */}
        {isLoading && (
          <div className="space-y-4">
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-[104px] rounded-xl bg-white border border-[#E5E2DC] animate-pulse"
                  />
                ))}
              </div>
              <div className="h-[44px] rounded-xl bg-white border border-[#E5E2DC] animate-pulse" />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 h-[360px] rounded-xl bg-white border border-[#E5E2DC] animate-pulse" />
              <div className="lg:col-span-5 h-[360px] rounded-xl bg-white border border-[#E5E2DC] animate-pulse" />
            </div>
          </div>
        )}

        {/* Unavailable Error State */}
        {isError && (
          <div className="rounded-xl bg-[#FFDAD6] border border-[#BA1A1A]/35 p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 text-sm text-[#93000A]">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>
                Overview metrics unavailable (database query failed:{' '}
                {error instanceof Error ? error.message : 'unknown error'}). Counts are not zero—they
                could not be fetched.
              </span>
            </div>
            <button
              type="button"
              onClick={() => void refetch()}
              className="px-3 py-1.5 rounded-lg bg-white text-xs font-semibold text-[#93000A] border border-[#BA1A1A]/30 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {data && (
          <>
            {/* Network Totals: 4 Primary KPI Cards + 3-Cell Secondary Strip */}
            <section aria-label="Network Totals" className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {primaryCards.map((card, index) => {
                  const Icon = card.icon
                  return (
                    <motion.div
                      key={card.label}
                      initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.38,
                        delay: index * ADMIN_CARD_STAGGER_DELAY,
                        ease: ADMIN_EASE,
                      }}
                      whileHover={prefersReduced ? undefined : { y: -2.5 }}
                    >
                      <Link
                        to={card.to}
                        className="block h-full bg-white border border-[#E5E2DC] rounded-xl p-4 shadow-[0_1px_2px_rgba(0,13,33,0.03)] hover:border-[#0B2341]/35 hover:shadow-[0_10px_22px_-10px_rgba(11,35,65,0.16)] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                      >
                        <div className="flex items-center justify-between text-[#44474E] mb-2">
                          <span className="text-[13px] font-medium">{card.label}</span>
                          <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
                        </div>
                        <div className="text-[26px] leading-tight font-bold text-[#000D21] tabular-nums">
                          <AnimatedCounter value={card.count} />
                        </div>
                      </Link>
                    </motion.div>
                  )
                })}
              </div>

              {/* Slim Divided Horizontal Strip for Secondary Metrics */}
              <motion.div
                initial={prefersReduced ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.36, delay: 0.22, ease: ADMIN_EASE }}
                className="bg-white border border-[#E5E2DC] rounded-xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#E5E2DC] shadow-[0_1px_2px_rgba(0,13,33,0.03)] overflow-hidden"
              >
                {secondaryMetrics.map((item) => (
                  <Link
                    key={item.label}
                    to={item.to}
                    className="px-4 py-2.5 flex items-center justify-between hover:bg-[#FBF9F5]/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0B2341]"
                  >
                    <span className="text-[13px] font-medium text-[#44474E]">{item.label}</span>
                    <span className="text-[14px] font-semibold text-[#000D21] tabular-nums">
                      <AnimatedCounter value={item.count} />
                    </span>
                  </Link>
                ))}
              </motion.div>
            </section>

            {/* Workspace Split: Left (7 cols) Catalog Completeness | Right (5 cols) Import Catalog Data */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Catalog Completeness Card */}
              <motion.section
                initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.26, ease: ADMIN_EASE }}
                aria-labelledby="completeness-heading"
                className="lg:col-span-7 bg-white border border-[#E5E2DC] rounded-xl p-5 shadow-[0_1px_2px_rgba(0,13,33,0.03)] flex flex-col"
              >
                {/* Card Header */}
                <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 pb-4 border-b border-[#E5E2DC]">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      aria-label={`${overallHealth}% weighted completeness score`}
                      className="relative w-10 h-10 shrink-0"
                    >
                      <svg className="w-10 h-10 -rotate-90" viewBox="0 0 36 36">
                        <circle
                          cx="18"
                          cy="18"
                          r={ringRadius}
                          fill="none"
                          stroke="#E5E2DC"
                          strokeWidth="3.2"
                        />
                        <motion.circle
                          cx="18"
                          cy="18"
                          r={ringRadius}
                          fill="none"
                          stroke={overallHealth === 100 ? '#15803D' : '#0B2341'}
                          strokeWidth="3.2"
                          strokeLinecap="round"
                          strokeDasharray={ringCircumference}
                          initial={
                            prefersReduced
                              ? { strokeDashoffset: ringOffset }
                              : { strokeDashoffset: ringCircumference }
                          }
                          animate={{ strokeDashoffset: ringOffset }}
                          transition={{ duration: 0.85, delay: 0.2, ease: ADMIN_EASE }}
                        />
                      </svg>
                      <span className="absolute inset-0 flex items-center justify-center text-[11px] font-bold text-[#000D21] tabular-nums">
                        {overallHealth}%
                      </span>
                    </div>

                    <div className="min-w-0">
                      <h2
                        id="completeness-heading"
                        className="text-[16px] font-semibold text-[#000D21] leading-snug"
                      >
                        Catalog completeness
                      </h2>
                      <p className="text-[13px] text-[#44474E]">
                        Weighted health across stop links, route sequences &amp; active services
                      </p>
                    </div>
                  </div>

                  <motion.button
                    type="button"
                    whileTap={{ scale: ADMIN_TAP_SCALE }}
                    onClick={() => navigate('/admin/checks')}
                    className="h-8 px-3 rounded-lg border border-[#E5E2DC] bg-white text-[13px] font-medium text-[#000D21] hover:bg-[#FBF9F5] shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                  >
                    Run checks
                  </motion.button>
                </div>

                {/* Three Divided Actionable Rows */}
                <div className="divide-y divide-[#E5E2DC] flex-1 flex flex-col justify-center">
                  {completenessRows.map((row, idx) => {
                    const isClean = row.count === 0
                    const isLast = idx === completenessRows.length - 1
                    return (
                      <div
                        key={row.title}
                        className={`${isLast ? 'pt-3.5 pb-1' : 'py-3.5'} space-y-2`}
                      >
                        <div className="flex items-center justify-between gap-4">
                          <div className="flex items-center gap-2 min-w-0">
                            {isClean ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#DCFCE7] text-[#15803D] text-[13px] font-bold tabular-nums">
                                0
                              </span>
                            ) : (
                              <span className="text-[15px] font-bold text-[#A04100] tabular-nums">
                                {row.count.toLocaleString('en-IN')}
                              </span>
                            )}
                            <span className="text-[14px] font-medium text-[#000D21] truncate">
                              {row.title}
                            </span>
                          </div>
                          <Link
                            to={row.to}
                            className="text-[13px] font-semibold text-[#0B2341] hover:underline shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] rounded"
                          >
                            {row.cta}
                          </Link>
                        </div>

                        <div className="flex items-center gap-3">
                          <div
                            className={`flex-1 h-1.5 rounded-full overflow-hidden ${
                              isClean ? 'bg-[#DCFCE7]' : 'bg-[#EFECE6]'
                            }`}
                          >
                            <motion.div
                              className={`h-full rounded-full ${
                                isClean ? 'bg-[#15803D]' : 'bg-[#0B2341]'
                              }`}
                              initial={prefersReduced ? { width: `${row.pct}%` } : { width: 0 }}
                              animate={{ width: `${row.pct}%` }}
                              transition={{
                                duration: 0.7,
                                delay: 0.25 + idx * 0.08,
                                ease: ADMIN_EASE,
                              }}
                            />
                          </div>
                          <span
                            className={`text-[12px] tabular-nums shrink-0 ${
                              isClean ? 'text-[#15803D] font-medium' : 'text-[#44474E]'
                            }`}
                          >
                            {row.progressLabel}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </motion.section>

              {/* Import Catalog Data Card */}
              <motion.div
                initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.3, ease: ADMIN_EASE }}
                className="lg:col-span-5 flex flex-col"
              >
                <AiCatalogIngestionPanel />
              </motion.div>
            </div>

            {/* Live Recent Activity Section (Populated from Overview API) */}
            {data.recentChanges && data.recentChanges.length > 0 && (
              <motion.section
                initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.34, ease: ADMIN_EASE }}
                aria-labelledby="recent-activity-heading"
                className="bg-white border border-[#E5E2DC] rounded-xl p-5 shadow-[0_1px_2px_rgba(0,13,33,0.03)]"
              >
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E5E2DC]">
                  <div>
                    <h2
                      id="recent-activity-heading"
                      className="text-[15px] font-semibold text-[#000D21]"
                    >
                      Recent catalog activity
                    </h2>
                    <p className="text-[12px] text-[#44474E]">
                      Latest verified mutations recorded in the PostgreSQL audit trail
                    </p>
                  </div>
                  <Link
                    to="/admin/activity"
                    className="text-[13px] font-semibold text-[#0B2341] hover:underline shrink-0"
                  >
                    Open Audit Logs →
                  </Link>
                </div>

                <ul className="divide-y divide-[#E5E2DC] mt-1">
                  {data.recentChanges.slice(0, 5).map((item) => (
                    <li
                      key={item.id}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="px-2 py-0.5 rounded bg-[#FBF9F5] border border-[#E5E2DC] text-[11px] font-semibold text-[#0B2341] uppercase">
                          {item.action}
                        </span>
                        <span className="font-medium text-[#000D21] truncate">
                          {item.resourceType} · <span className="font-mono">{item.resourceKey}</span>
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[12px] text-[#44474E] shrink-0">
                        <span className="font-mono">@{item.actorUsername}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                            item.outcome === 'SUCCESS'
                              ? 'bg-[#DCFCE7] text-[#15803D]'
                              : 'bg-[#FFDAD6] text-[#93000A]'
                          }`}
                        >
                          {item.outcome}
                        </span>
                        <span className="tabular-nums">{formatRelativeTime(item.createdAt)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </motion.section>
            )}
          </>
        )}
      </motion.div>
    </AdminShell>
  )
}
