import { useState, useEffect, useCallback, type FC, type ReactNode } from 'react';
import { tokenStorage, type StoredUser } from '../utils/tokenStorage';
import { AuthContext } from './authContextInstance';
import { logoutUser } from '../api/authApi';
import { fetchMyProfile, isBackendAuthSession, mapProfileToStoredUser } from '../api/profileApi';
import { getImportableGuestConversations } from '../utils/aiHistoryStorage';
import { toast } from './ToastContext';

const GUEST_IMPORT_PENDING_KEY = 'onego_ai_import_pending';

export const AuthProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<StoredUser | null>(() => tokenStorage.getUser());
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => tokenStorage.isAuthenticated());

  // Hydrate full profile & saved travel preferences from PostgreSQL on app load
  useEffect(() => {
    if (!tokenStorage.isAuthenticated() || !isBackendAuthSession()) return;

    let cancelled = false;
    fetchMyProfile()
      .then((profile) => {
        if (cancelled) return;
        const hydrated = mapProfileToStoredUser(profile, tokenStorage.getUser());
        tokenStorage.setUser(hydrated);
        setUser(hydrated);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const status = (err as { status?: number })?.status;
        if (status === 401) {
          tokenStorage.clear();
          sessionStorage.removeItem(GUEST_IMPORT_PENDING_KEY);
          setUser(null);
          setIsAuthenticated(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Automatically clear stale account session on expired/rejected JWT responses
  useEffect(() => {
    const handleAuthExpired = () => {
      tokenStorage.clear();
      sessionStorage.removeItem(GUEST_IMPORT_PENDING_KEY);
      setUser(null);
      setIsAuthenticated(false);
      toast.warning('Your session expired. Switched back to guest mode.');
    };
    window.addEventListener('onego:auth-expired', handleAuthExpired);
    return () => window.removeEventListener('onego:auth-expired', handleAuthExpired);
  }, []);

  // Keep state synchronized with localStorage across windows/tabs
  useEffect(() => {
    const handleStorageChange = () => {
      setUser(tokenStorage.getUser());
      setIsAuthenticated(tokenStorage.isAuthenticated());
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  const login = useCallback((userData: StoredUser, token: string = 'onego_jwt_token_sample') => {
    tokenStorage.setToken(token);
    tokenStorage.setUser(userData);
    setUser(userData);
    setIsAuthenticated(true);

    if (token !== 'onego_jwt_token_sample' && getImportableGuestConversations().length > 0) {
      try {
        sessionStorage.setItem(GUEST_IMPORT_PENDING_KEY, '1');
        window.dispatchEvent(new Event('onego:guest-import-available'));
      } catch {
        // Ignore sessionStorage errors
      }
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutUser();
    } catch (err) {
      console.warn('Failed to notify backend on logout:', err);
    } finally {
      tokenStorage.clear();
      try {
        sessionStorage.removeItem(GUEST_IMPORT_PENDING_KEY);
      } catch {
        // Ignore
      }
      setUser(null);
      setIsAuthenticated(false);
      toast.success('Logged out successfully');
    }
  }, []);

  const updateUser = useCallback((partialData: Partial<StoredUser>) => {
    setUser((prev) => {
      if (!prev) return null;
      const updated = { ...prev, ...partialData };
      tokenStorage.setUser(updated);
      return updated;
    });
  }, []);

  return (
    <AuthContext.Provider value={{ user, isAuthenticated, login, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
};
