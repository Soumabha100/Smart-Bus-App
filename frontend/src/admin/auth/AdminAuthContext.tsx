import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { adminApi, registerUnauthorizedHandler } from '../api/adminApi'
import { AdminAuthContext } from './adminAuthHook'
import type { AdminSessionUser } from '../types/admin'

const SESSION_TTL_FALLBACK_MS = 60 * 60 * 1000

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [user, setUser] = useState<AdminSessionUser | null>(null)
  const [checkingSession, setCheckingSession] = useState(true)
  const [sessionExpiredUser, setSessionExpiredUser] = useState<string | null>(null)
  const [expiresAtMs, setExpiresAtMs] = useState<number | null>(null)
  const [secondsRemaining, setSecondsRemaining] = useState<number | null>(null)
  const previousUsernameRef = useRef<string | null>(null)

  const applyAuthenticatedUser = useCallback(
    (nextUser: AdminSessionUser | null) => {
      if (nextUser && previousUsernameRef.current && previousUsernameRef.current !== nextUser.username) {
        queryClient.clear()
      }
      previousUsernameRef.current = nextUser ? nextUser.username : null
      setUser(nextUser)
      if (nextUser?.sessionExpiresAt) {
        setExpiresAtMs(Date.parse(nextUser.sessionExpiresAt))
      } else if (nextUser) {
        setExpiresAtMs((prev) => prev ?? Date.now() + SESSION_TTL_FALLBACK_MS)
      } else {
        setExpiresAtMs(null)
        setSecondsRemaining(null)
      }
    },
    [queryClient],
  )

  const refreshMe = useCallback(async () => {
    try {
      const me = await adminApi.me()
      applyAuthenticatedUser(me)
      setSessionExpiredUser(null)
    } catch {
      applyAuthenticatedUser(null)
    } finally {
      setCheckingSession(false)
    }
  }, [applyAuthenticatedUser])

  useEffect(() => {
    let active = true
    adminApi
      .me()
      .then((me) => {
        if (!active) return
        applyAuthenticatedUser(me)
        setSessionExpiredUser(null)
      })
      .catch(() => {
        if (!active) return
        applyAuthenticatedUser(null)
      })
      .finally(() => {
        if (active) setCheckingSession(false)
      })
    return () => {
      active = false
    }
  }, [applyAuthenticatedUser])

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      const currentUsername = previousUsernameRef.current
      if (currentUsername) {
        setSessionExpiredUser(currentUsername)
      }
      setUser(null)
    })
    return () => registerUnauthorizedHandler(null)
  }, [])

  useEffect(() => {
    if (!expiresAtMs || !user) {
      return
    }
    const id = window.setInterval(() => {
      const rem = Math.max(0, Math.floor((expiresAtMs - Date.now()) / 1000))
      setSecondsRemaining(rem)
      if (rem === 0 && previousUsernameRef.current) {
        setSessionExpiredUser(previousUsernameRef.current)
      }
    }, 1000)
    return () => window.clearInterval(id)
  }, [expiresAtMs, user])

  const login = useCallback(
    async (username: string, password: string) => {
      const loggedIn = await adminApi.login(username, password)
      if (sessionExpiredUser && loggedIn.username !== sessionExpiredUser) {
        queryClient.clear()
      }
      setSessionExpiredUser(null)
      setExpiresAtMs(
        loggedIn.sessionExpiresAt
          ? Date.parse(loggedIn.sessionExpiresAt)
          : Date.now() + SESSION_TTL_FALLBACK_MS,
      )
      previousUsernameRef.current = loggedIn.username
      setUser(loggedIn)
      return loggedIn
    },
    [queryClient, sessionExpiredUser],
  )

  const logout = useCallback(async () => {
    try {
      await adminApi.logout()
    } finally {
      previousUsernameRef.current = null
      setSessionExpiredUser(null)
      setUser(null)
      setExpiresAtMs(null)
      setSecondsRemaining(null)
      queryClient.clear()
    }
  }, [queryClient])

  const dismissExpiredModal = useCallback(() => {
    setSessionExpiredUser(null)
    previousUsernameRef.current = null
    queryClient.clear()
  }, [queryClient])

  return (
    <AdminAuthContext.Provider
      value={{
        user,
        checkingSession,
        sessionExpiredUser,
        secondsRemaining,
        login,
        logout,
        refreshMe,
        dismissExpiredModal,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  )
}
