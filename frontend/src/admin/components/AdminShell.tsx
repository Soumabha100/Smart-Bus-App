import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  Activity,
  Building2,
  BusFront,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  GitBranch,
  History,
  Landmark,
  LayoutGrid,
  LogOut,
  MapPin,
  Menu,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Table2,
  Waypoints,
  X,
} from 'lucide-react'
import { useAdminAuth } from '../auth/adminAuthHook'
import { useAdminCsvImport } from '../context/adminCsvImportHook'
import { OneGoBrandMark } from './AdminBrandLogo'
import { ADMIN_EASE, ADMIN_SPRING, ADMIN_TAP_SCALE } from './adminMotionConfig'

interface NavItem {
  to: string
  label: string
  icon: typeof LayoutGrid
  end?: boolean
  ownerBadge?: boolean
}

const CATALOG_NAV: NavItem[] = [
  { to: '/admin', label: 'Overview', icon: LayoutGrid, end: true },
  { to: '/admin/services', label: 'Bus Services', icon: BusFront },
  { to: '/admin/operators', label: 'Operators', icon: Building2 },
  { to: '/admin/routes', label: 'Routes', icon: Waypoints },
  { to: '/admin/stops', label: 'Stops', icon: MapPin },
  { to: '/admin/cities', label: 'Cities', icon: Landmark },
]

const TOOLS_NAV: NavItem[] = [
  { to: '/admin/tables', label: 'Table Explorer', icon: Table2 },
  { to: '/admin/checks', label: 'Data Checks', icon: ShieldCheck },
  { to: '/admin/fields', label: 'Custom Fields', icon: SlidersHorizontal, ownerBadge: true },
  { to: '/admin/schema', label: 'Schema Changes', icon: GitBranch, ownerBadge: true },
  { to: '/admin/activity', label: 'Activity Logs', icon: Activity },
]

function getInitials(displayName?: string | null, username?: string | null): string {
  const source = (displayName || username || 'AD').trim()
  const parts = source.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  }
  return source.slice(0, 2).toUpperCase()
}

export function AdminShell({
  breadcrumb,
  primaryAction,
  children,
}: {
  breadcrumb: string
  primaryAction?: ReactNode
  children: ReactNode
}) {
  const { user, logout, secondsRemaining } = useAdminAuth()
  const csvImport = useAdminCsvImport()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const prefersReduced = useReducedMotion()

  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const profileRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!profileOpen) return
    const handlePointerDown = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false)
      }
    }
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileOpen(false)
    }
    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleEsc)
    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleEsc)
    }
  }, [profileOpen])

  const handleRefresh = async () => {
    setRefreshing(true)
    try {
      await queryClient.invalidateQueries()
    } finally {
      window.setTimeout(() => setRefreshing(false), 450)
    }
  }

  const handleLogout = async () => {
    setProfileOpen(false)
    await logout()
    navigate('/admin/login', { replace: true })
  }

  const targetIsShared = user?.dbTargetMode === 'NEON_SHARED_DEV'
  const showExpiryWarning = secondsRemaining !== null && secondsRemaining <= 180
  const initials = getInitials(user?.displayName, user?.username)

  const renderNavSection = (
    title: string,
    items: NavItem[],
    isCompact: boolean,
    indicatorLayoutId: string,
  ) => (
    <div>
      <div className="h-6 flex items-center px-2.5 mb-1.5 overflow-hidden">
        {!isCompact ? (
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#44474E]/80 whitespace-nowrap">
            {title}
          </span>
        ) : (
          <span className="w-full border-t border-[#E5E2DC]" aria-hidden="true" />
        )}
      </div>
      <ul className="space-y-0.5">
        {items.map((item) => {
          const Icon = item.icon
          return (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                onClick={() => setMobileOpen(false)}
                title={isCompact ? item.label : undefined}
                className={({ isActive }) =>
                  `relative flex items-center rounded-lg text-[13.5px] font-medium transition-colors overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] focus-visible:ring-offset-1 ${
                    isCompact ? 'justify-center px-0 h-10 w-full' : 'justify-between gap-2 px-2.5 py-2'
                  } ${isActive ? 'text-white' : 'text-[#44474E] hover:text-[#000D21] hover:bg-[#FBF9F5]'}`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span
                        layoutId={indicatorLayoutId}
                        transition={prefersReduced ? { duration: 0 } : ADMIN_SPRING}
                        className="absolute inset-0 rounded-lg bg-[#0B2341]"
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={`relative z-10 flex items-center min-w-0 ${
                        isCompact ? 'justify-center' : 'gap-2.5'
                      }`}
                    >
                      <Icon
                        strokeWidth={1.75}
                        className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                          isActive ? 'text-white' : 'text-[#44474E]'
                        }`}
                      />
                      <AnimatePresence initial={false}>
                        {!isCompact && (
                          <motion.span
                            initial={prefersReduced ? false : { opacity: 0, width: 0 }}
                            animate={{ opacity: 1, width: 'auto' }}
                            exit={prefersReduced ? undefined : { opacity: 0, width: 0 }}
                            transition={{ duration: 0.16, ease: ADMIN_EASE }}
                            className="truncate whitespace-nowrap"
                          >
                            {item.label}
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </span>
                    {!isCompact && item.ownerBadge && (
                      <span
                        className={`relative z-10 text-[11px] font-medium px-1.5 py-0.5 rounded border shrink-0 transition-colors ${
                          isActive
                            ? 'bg-white/15 text-white border-white/20'
                            : 'border-[#E5E2DC] text-[#44474E] bg-[#FBF9F5]'
                        }`}
                      >
                        Owner
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            </li>
          )
        })}
      </ul>
    </div>
  )

  return (
    <div className="min-h-screen flex bg-[#FBF9F5] text-[#000D21]">
      {/* Desktop Sticky Collapsible Sidebar */}
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? 68 : 252 }}
        transition={prefersReduced ? { duration: 0 } : ADMIN_SPRING}
        className="hidden lg:flex flex-col shrink-0 bg-white border-r border-[#E5E2DC] sticky top-0 h-screen overflow-hidden select-none"
        aria-label="Sidebar Navigation"
      >
        <div
          className={`h-14 shrink-0 flex items-center border-b border-[#E5E2DC] ${
            collapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          {!collapsed && (
            <Link
              to="/admin"
              className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] rounded-md min-w-0"
            >
              <OneGoBrandMark showSubtitle={false} />
            </Link>
          )}
          <motion.button
            type="button"
            whileTap={{ scale: ADMIN_TAP_SCALE }}
            onClick={() => setCollapsed((c) => !c)}
            className="w-7 h-7 rounded-md border border-[#E5E2DC] bg-white text-[#44474E] hover:text-[#000D21] hover:bg-[#FBF9F5] inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
            ) : (
              <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
            )}
          </motion.button>
        </div>

        <nav
          className="flex-1 overflow-y-auto overflow-x-hidden p-3 space-y-5 admin-table-scroll"
          aria-label="Admin Navigation"
        >
          {renderNavSection('Catalog', CATALOG_NAV, collapsed, 'admin-sidebar-active-pill')}
          {renderNavSection('Explorer & Governance', TOOLS_NAV, collapsed, 'admin-sidebar-active-pill')}
        </nav>
      </motion.aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: ADMIN_EASE }}
              className="fixed inset-0 bg-[#0B2341]/40 backdrop-blur-2xs"
              onClick={() => setMobileOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={prefersReduced ? { duration: 0 } : ADMIN_SPRING}
              className="relative z-10 w-[256px] max-w-[85vw] bg-white h-full border-r border-[#E5E2DC] flex flex-col overflow-hidden"
            >
              <div className="h-14 px-4 flex items-center justify-between border-b border-[#E5E2DC] shrink-0">
                <OneGoBrandMark showSubtitle={false} />
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="p-1.5 rounded-md text-[#44474E] hover:text-[#000D21] hover:bg-[#FBF9F5]"
                  aria-label="Close menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto p-3 space-y-5">
                {renderNavSection('Catalog', CATALOG_NAV, false, 'admin-mobile-active-pill')}
                {renderNavSection('Explorer & Governance', TOOLS_NAV, false, 'admin-mobile-active-pill')}
              </nav>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Top Navigation Bar */}
        <header className="h-14 shrink-0 bg-white/95 backdrop-blur-md border-b border-[#E5E2DC] px-4 lg:px-6 flex items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden w-9 h-9 rounded-lg bg-white border border-[#E5E2DC] text-[#000D21] hover:bg-[#FBF9F5] inline-flex items-center justify-center shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[14px] min-w-0">
              <Link
                to="/admin"
                className="text-[#44474E] hover:text-[#000D21] transition-colors hidden sm:inline whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] rounded"
              >
                Catalog Console
              </Link>
              <span className="text-[#44474E]/50 hidden sm:inline">/</span>
              <span className="font-medium text-[#000D21] truncate">{breadcrumb}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {(csvImport.importing ||
              (csvImport.rows.length > 0 && !location.pathname.startsWith('/admin/services/new'))) && (
              <motion.button
                type="button"
                whileTap={{ scale: ADMIN_TAP_SCALE }}
                onClick={() => navigate('/admin/services/new?mode=csv')}
                title="Return to staged Bulk CSV importer (progress preserved)"
                className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-[12px] font-semibold border transition-colors cursor-pointer ${
                  csvImport.importing
                    ? 'bg-[#FFF7F0] border-[#FC7728]/50 text-[#A04100]'
                    : 'bg-[#FBF9F5] border-[#E5E2DC] text-[#0B2341] hover:bg-[#F5F3EF]'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#FC7728]" />
                {csvImport.importing
                  ? `CSV Syncing ${csvImport.progress.done}/${csvImport.progress.total}`
                  : `CSV Batch (${csvImport.summary.savedCount}/${csvImport.rows.length})`}
              </motion.button>
            )}

            {/* Environment Chip */}
            <span
              className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#E5E2DC] bg-[#FBF9F5] text-[13px] font-medium text-[#000D21]"
              title={`PostgreSQL Target: ${user?.dbTargetLabel || 'Local PostgreSQL'} (${user?.dbTargetMode ?? 'LOCAL_DISPOSABLE'})`}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  targetIsShared ? 'bg-[#FC7728]' : 'bg-[#16834A]'
                }`}
                aria-hidden="true"
              />
              {targetIsShared ? 'Neon Shared Dev' : 'Local Postgres'}
            </span>

            {showExpiryWarning && secondsRemaining !== null && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[12px] font-semibold bg-[#FFDAD6] text-[#93000A]">
                <Clock className="w-3.5 h-3.5" />
                {Math.floor(secondsRemaining / 60)}:{String(secondsRemaining % 60).padStart(2, '0')}
              </span>
            )}

            {/* Quick Audit Logs Button */}
            <motion.button
              type="button"
              whileTap={{ scale: ADMIN_TAP_SCALE }}
              onClick={() => navigate('/admin/activity')}
              className="w-9 h-9 rounded-lg border border-[#E5E2DC] bg-white text-[#44474E] hover:text-[#000D21] hover:bg-[#FBF9F5] inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
              title="Open Activity Logs"
              aria-label="Open Activity Logs"
            >
              <History className="w-[18px] h-[18px]" strokeWidth={1.75} />
            </motion.button>

            {/* Refresh Catalog Metrics Button */}
            <motion.button
              type="button"
              whileTap={{ scale: ADMIN_TAP_SCALE }}
              onClick={handleRefresh}
              className="w-9 h-9 rounded-lg border border-[#E5E2DC] bg-white text-[#44474E] hover:text-[#000D21] hover:bg-[#FBF9F5] inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
              title="Refresh catalog metrics"
              aria-label="Refresh catalog metrics"
            >
              <RefreshCw
                strokeWidth={1.75}
                className={`w-[18px] h-[18px] ${refreshing ? 'animate-spin text-[#FC7728]' : ''}`}
              />
            </motion.button>

            {primaryAction}

            {/* Administrator Profile Avatar Dropdown */}
            <div className="relative" ref={profileRef}>
              <motion.button
                type="button"
                whileTap={{ scale: ADMIN_TAP_SCALE }}
                onClick={() => setProfileOpen((o) => !o)}
                className="h-9 pl-1.5 pr-2.5 rounded-lg border border-[#E5E2DC] bg-white hover:bg-[#FBF9F5] inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                aria-label={`Account menu (${initials})`}
              >
                <span className="w-6 h-6 rounded-full bg-[#0B2341] text-white text-[11px] font-semibold inline-flex items-center justify-center">
                  {initials}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#44474E] transition-transform duration-150 ${
                    profileOpen ? 'rotate-180' : ''
                  }`}
                />
              </motion.button>

              <AnimatePresence>
                {profileOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.97 }}
                    transition={{ duration: 0.16, ease: ADMIN_EASE }}
                    role="menu"
                    className="absolute right-0 mt-2 w-64 rounded-xl bg-white border border-[#E5E2DC] shadow-[0_18px_40px_-12px_rgba(11,35,65,0.18)] p-2 z-30"
                  >
                    <div className="rounded-lg bg-[#FBF9F5] border border-[#E5E2DC] px-3 py-2.5 mb-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#000D21] truncate">
                          {user?.displayName || user?.username}
                        </span>
                        <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#0B2341] text-white">
                          {user?.role}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#44474E] font-mono mt-0.5 truncate">
                        @{user?.username} · {user?.dbTargetLabel || 'Local Postgres'}
                      </div>
                    </div>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileOpen(false)
                        navigate('/admin/activity')
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#000D21] hover:bg-[#FBF9F5] transition-colors cursor-pointer"
                    >
                      <History className="w-3.5 h-3.5 text-[#A04100]" />
                      View Admin Audit Logs
                    </button>

                    <div className="my-1 border-t border-[#E5E2DC]" />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#BA1A1A] hover:bg-[#FFDAD6]/50 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign out of console
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 py-4 sm:py-5 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Global CSV Batch Completion & Auto-Clear Toast Notification */}
      <AnimatePresence>
        {csvImport.completionToast && (
          <motion.div
            key={csvImport.completionToast.id}
            role="status"
            aria-live="polite"
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.97 }}
            transition={{ duration: 0.22, ease: ADMIN_EASE }}
            className="fixed bottom-5 right-5 z-50 w-[min(400px,calc(100vw-2rem))] rounded-xl bg-[#0B2341] text-white border border-white/15 shadow-[0_20px_48px_-14px_rgba(11,35,65,0.5)] overflow-hidden"
          >
            <div className="p-4 flex items-start gap-3">
              <span className="w-8 h-8 rounded-lg bg-[#16834A] text-white inline-flex items-center justify-center shrink-0 mt-0.5">
                <CheckCircle2 className="w-4 h-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold tracking-tight text-white">
                  {csvImport.completionToast.title}
                </div>
                <p className="text-[11px] text-[#DCE4EE] mt-0.5">
                  {csvImport.completionToast.variant === 'countdown' &&
                  csvImport.autoClearSecondsLeft !== null
                    ? `Clearing temporary workspace & freeing memory in ${csvImport.autoClearSecondsLeft}s…`
                    : csvImport.completionToast.subtitle}
                </p>

                {csvImport.completionToast.variant === 'countdown' &&
                  csvImport.autoClearSecondsLeft !== null && (
                    <div className="flex items-center gap-2 mt-2.5">
                      <button
                        type="button"
                        onClick={() => csvImport.clearCsv(true)}
                        className="px-2.5 py-1 rounded-md bg-[#FC7728] text-white text-[11px] font-bold hover:bg-[#e5681f] cursor-pointer"
                      >
                        Clear Now
                      </button>
                      <button
                        type="button"
                        onClick={csvImport.cancelAutoClear}
                        className="px-2.5 py-1 rounded-md bg-white/10 text-white text-[11px] font-semibold hover:bg-white/20 cursor-pointer"
                      >
                        Keep List
                      </button>
                    </div>
                  )}
              </div>

              <button
                type="button"
                onClick={csvImport.dismissToast}
                aria-label="Dismiss notification"
                className="p-1 rounded-md text-white/70 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {csvImport.completionToast.variant === 'countdown' &&
              csvImport.autoClearSecondsLeft !== null && (
                <div className="h-1 w-full bg-white/15">
                  <motion.div
                    className="h-full bg-[#FC7728]"
                    initial={{ width: '100%' }}
                    animate={{
                      width: `${Math.max(0, Math.min(100, (csvImport.autoClearSecondsLeft / 10) * 100))}%`,
                    }}
                    transition={{ duration: 0.9, ease: 'linear' }}
                  />
                </div>
              )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
