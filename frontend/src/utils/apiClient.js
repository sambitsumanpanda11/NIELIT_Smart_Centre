// Centralized API client for authenticated FastAPI requests with transparent token refresh

export const API_BASE =
  typeof window !== 'undefined' && window.location.hostname === 'localhost'
    ? 'http://localhost:8000'
    : 'http://127.0.0.1:8000';

let inMemoryAccessToken = null;
let refreshPromise = null;
let sessionExpiredHandler = null;

export function setAccessToken(token) {
  inMemoryAccessToken = token || null;
}

export function getAccessToken() {
  return inMemoryAccessToken;
}

export function setSessionExpiredHandler(handler) {
  sessionExpiredHandler = typeof handler === 'function' ? handler : null;
}

/**
 * Attempts a single-flight refresh against /auth/refresh using the HttpOnly cookie.
 */
export async function refreshAccessToken() {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
      });
      if (!res.ok) {
        inMemoryAccessToken = null;
        return null;
      }
      const data = await res.json();
      inMemoryAccessToken = data?.access_token || null;
      return data;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

/**
 * Authenticated fetch wrapper.
 * Automatically attaches Bearer token, sends credentials, and refreshes once on 401.
 */
export async function apiFetch(endpoint, options = {}) {
  const url = endpoint.startsWith('http') ? endpoint : `${API_BASE}${endpoint}`;

  const buildHeaders = (tokenOverride) => {
    const headers = new Headers(options.headers || {});
    if (typeof options.body === 'string' && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const token = tokenOverride !== undefined ? tokenOverride : inMemoryAccessToken;
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return headers;
  };

  let response = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: buildHeaders(),
  });

  if (response.status === 401 && !options._skipAuthRetry) {
    const refreshed = await refreshAccessToken();
    if (refreshed?.access_token) {
      response = await fetch(url, {
        ...options,
        _skipAuthRetry: true,
        credentials: 'include',
        headers: buildHeaders(refreshed.access_token),
      });
    } else if (sessionExpiredHandler) {
      sessionExpiredHandler();
    }
  }

  return response;
}
