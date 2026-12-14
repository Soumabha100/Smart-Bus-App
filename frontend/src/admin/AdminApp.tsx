import { useState, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'framer-motion'
import { Lock } from 'lucide-react'
import { AdminAuthProvider } from './auth/AdminAuthContext'
import { useAdminAuth } from './auth/adminAuthHook'
import { AdminCsvImportProvider } from './context/AdminCsvImportContext'
import { AdminLoginPage } from './pages/AdminLoginPage'
import { AdminOverviewPage } from './pages/AdminOverviewPage'
import { BusServicesListPage } from './pages/BusServicesListPage'
import { BusServiceComposerPage } from './pages/BusServiceComposerPage'
import { OperatorsPage } from './pages/OperatorsPage'
import { RoutesPage } from './pages/RoutesPage'
import { StopsPage } from './pages/StopsPage'
import { CitiesPage } from './pages/CitiesPage'
import { TableExplorerPage } from './pages/TableExplorerPage'
import { DataChecksPage } from './pages/DataChecksPage'
import { CustomFieldsPage } from './pages/CustomFieldsPage'
import { SchemaChangesPage } from './pages/SchemaChangesPage'
import { ActivityPage } from './pages/ActivityPage'

const adminQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

function SessionExpiredReauthOverlay() {
  const { sessionExpiredUser, user, login, dismissExpiredModal } = useAdminAuth()
  const [password, setPassword] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  if (!sessionExpiredUser || user) {
    return null
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setErr(null)
    try {
      await login(sessionExpiredUser, password)
      setPassword('')
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Fresh sign-in failed.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B2341]/60 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-2xl bg-white border border-[#C4C6CE] shadow-xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-[#A04100]">
          <Lock className="w-5 h-5" />
          <h2 className="text-base font-extrabold text-[#000D21]">Session Expired</h2>
        </div>
        <p className="text-xs text-[#44474E]">
          Your 1-hour session expired. Sign back in as{' '}
          <span className="font-mono font-bold text-[#0B2341]">{sessionExpiredUser}</span> to keep unsaved input cleanly.
        </p>
        <form onSubmit={submit} className="space-y-3 text-xs">
          <input
            type="password"
            required
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Re-enter administrator password"
            className="w-full rounded-xl border border-[#C4C6CE] px-3.5 py-2.5 text-sm"
          />
          {err && <p className="text-[#BA1A1A] font-semibold">{err}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={dismissExpiredModal}
              className="px-3.5 py-2 rounded-xl border border-[#C4C6CE] font-bold text-[#44474E]"
            >
              Sign in as different user
            </button>
            <button
              type="submit"
              disabled={loading || !password}
              className="px-4 py-2 rounded-xl bg-[#0B2341] text-white font-bold"
            >
              {loading ? 'Restoring…' : 'Resume Session'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, checkingSession, sessionExpiredUser } = useAdminAuth()

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#FBF9F5] flex items-center justify-center text-sm font-semibold text-[#44474E]">
        Verifying local administrator session…
      </div>
    )
  }

  if (!user && !sessionExpiredUser) {
    return <Navigate to="/admin/login" replace />
  }

  return (
    <>
      {children}
      <SessionExpiredReauthOverlay />
    </>
  )
}

function LoginGuardRoute() {
  const { user, checkingSession } = useAdminAuth()
  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#FBF9F5] flex items-center justify-center text-sm font-semibold text-[#44474E]">
        Loading One Go Bus Admin…
      </div>
    )
  }
  if (user) {
    return <Navigate to="/admin" replace />
  }
  return <AdminLoginPage />
}

export function AdminApp() {
  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={adminQueryClient}>
      <BrowserRouter>
        <AdminAuthProvider>
          <AdminCsvImportProvider>
            <Routes>
            <Route path="/admin/login" element={<LoginGuardRoute />} />
            <Route path="/admin" element={<ProtectedRoute><AdminOverviewPage /></ProtectedRoute>} />
            <Route path="/admin/services" element={<ProtectedRoute><BusServicesListPage /></ProtectedRoute>} />
            <Route path="/admin/services/new" element={<ProtectedRoute><BusServiceComposerPage /></ProtectedRoute>} />
            <Route path="/admin/services/:id/edit" element={<ProtectedRoute><BusServiceComposerPage /></ProtectedRoute>} />
            <Route path="/admin/operators" element={<ProtectedRoute><OperatorsPage /></ProtectedRoute>} />
            <Route path="/admin/routes" element={<ProtectedRoute><RoutesPage /></ProtectedRoute>} />
            <Route path="/admin/routes/:id" element={<ProtectedRoute><RoutesPage /></ProtectedRoute>} />
            <Route path="/admin/stops" element={<ProtectedRoute><StopsPage /></ProtectedRoute>} />
            <Route path="/admin/cities" element={<ProtectedRoute><CitiesPage /></ProtectedRoute>} />
            <Route path="/admin/tables" element={<ProtectedRoute><TableExplorerPage /></ProtectedRoute>} />
            <Route path="/admin/tables/:resource" element={<ProtectedRoute><TableExplorerPage /></ProtectedRoute>} />
            <Route path="/admin/checks" element={<ProtectedRoute><DataChecksPage /></ProtectedRoute>} />
            <Route path="/admin/fields" element={<ProtectedRoute><CustomFieldsPage /></ProtectedRoute>} />
            <Route path="/admin/schema" element={<ProtectedRoute><SchemaChangesPage /></ProtectedRoute>} />
            <Route path="/admin/activity" element={<ProtectedRoute><ActivityPage /></ProtectedRoute>} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
            </Routes>
          </AdminCsvImportProvider>
        </AdminAuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
    </MotionConfig>
  )
}
