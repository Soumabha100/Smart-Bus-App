import { useState, useEffect, useCallback, type FC, type ReactNode } from 'react';
import { tokenStorage, type StoredUser } from '../utils/tokenStorage';
import { AuthContext } from './authContextInstance';
import { logoutUser } from '../api/authApi';
import { fetchMyProfile, isBackendAuthSession, mapProfileToStoredUser } from '../api/profileApi';
import { toast } from './ToastContext';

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
          setUser(null);
          setIsAuthenticated(false);
        }
      });

    return () => {
      cancelled = true;
    };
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
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutUser();
    } catch (err) {
      console.warn('Failed to notify backend on logout:', err);
    } finally {
      tokenStorage.clear();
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
