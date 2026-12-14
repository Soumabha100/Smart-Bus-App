import { createContext, useContext } from 'react'
import type { AdminSessionUser } from '../types/admin'

export interface AdminAuthContextValue {
  user: AdminSessionUser | null
  checkingSession: boolean
  sessionExpiredUser: string | null
  secondsRemaining: number | null
  login: (username: string, password: string) => Promise<AdminSessionUser>
  logout: () => Promise<void>
  refreshMe: () => Promise<void>
  dismissExpiredModal: () => void
}

export const AdminAuthContext = createContext<AdminAuthContextValue | null>(null)

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext)
  if (!ctx) {
    throw new Error('useAdminAuth must be used inside AdminAuthProvider')
  }
  return ctx
}
