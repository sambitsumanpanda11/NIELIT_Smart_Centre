import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthContext } from './authContextStore';
import {
  API_BASE,
  refreshAccessToken,
  setAccessToken,
  setSessionExpiredHandler,
} from '../utils/apiClient';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [sessionMessage, setSessionMessage] = useState('');

  // Handle transparent session expiration triggered by apiFetch 401 after failed refresh
  useEffect(() => {
    setSessionExpiredHandler(() => {
      setAccessToken(null);
      setUser(null);
      setSessionMessage('Your session has expired. Please sign in again.');
    });
    return () => setSessionExpiredHandler(null);
  }, []);

  // Rehydrate active session via HttpOnly refresh cookie on initial app mount
  useEffect(() => {
    let active = true;
    async function restoreSession() {
      try {
        const data = await refreshAccessToken();
        if (active && data?.access_token && data?.user) {
          setAccessToken(data.access_token);
          setUser(data.user);
        }
      } catch {
        // No active refresh cookie; user starts unauthenticated
      } finally {
        if (active) setIsInitializing(false);
      }
    }
    restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async ({ identifier, password, rememberMe }) => {
    const response = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        identifier,
        password,
        remember_me: Boolean(rememberMe),
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const msg =
        typeof data?.detail === 'string'
          ? data.detail
          : Array.isArray(data?.detail)
          ? data.detail[0]?.msg || 'Invalid login request.'
          : 'Unable to sign in. Please check your credentials.';
      const err = new Error(msg);
      err.status = response.status;
      throw err;
    }

    setAccessToken(data.access_token);
    setUser(data.user);
    setSessionMessage('');
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch(`${API_BASE}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Clear local session state even if network request fails
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const clearSessionMessage = useCallback(() => {
    setSessionMessage('');
  }, []);

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isInitializing,
      sessionMessage,
      clearSessionMessage,
      login,
      logout,
      isAdmin: (user?.role || '').toLowerCase() === 'administrator',
      isFaculty: (user?.role || '').toLowerCase() === 'faculty',
      isStaff: (user?.role || '').toLowerCase() === 'staff',
    }),
    [user, isInitializing, sessionMessage, clearSessionMessage, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
