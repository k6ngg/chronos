import type { AuthSessionResponse, AuthUser, LoginInput, RegisterInput } from '@chronos/shared';
import { API_URL } from '../config.js';

const STORAGE_KEY = 'chronos.auth.session.v1';

export interface StoredAuthSession {
  user: AuthUser;
  accessToken: string;
  expiresAt: number;
}

export function loadStoredSession(): StoredAuthSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredAuthSession;
    if (!parsed?.user?.id || !parsed?.accessToken) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: StoredAuthSession): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function clearStoredSession(): void {
  localStorage.removeItem(STORAGE_KEY);
}

async function parseAuthResponse(res: Response): Promise<StoredAuthSession> {
  const body = (await res.json().catch(() => ({}))) as Partial<AuthSessionResponse> & {
    error?: string;
  };
  if (!res.ok || !body.accessToken || !body.user || !body.expiresAt) {
    throw new Error(body.error ?? `Falha na autenticação (HTTP ${res.status})`);
  }
  const session: StoredAuthSession = {
    user: body.user,
    accessToken: body.accessToken,
    expiresAt: body.expiresAt,
  };
  saveStoredSession(session);
  return session;
}

export async function apiRegister(input: RegisterInput): Promise<StoredAuthSession> {
  const res = await fetch(`${API_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(input),
  });
  return parseAuthResponse(res);
}

export async function apiLogin(input: LoginInput): Promise<StoredAuthSession> {
  const res = await fetch(`${API_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(input),
  });
  return parseAuthResponse(res);
}

let inFlightRefresh: Promise<StoredAuthSession | null> | null = null;

export async function refreshAccessTokenIfNeeded(force = false): Promise<StoredAuthSession | null> {
  const current = loadStoredSession();
  const safetyBufferMs = 60_000;

  if (!force && current && current.expiresAt - safetyBufferMs > Date.now()) {
    return current;
  }

  if (!navigator.onLine) {
    // Offline-First: keep local user session open even if JWT expired while offline
    return current;
  }

  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    try {
      const res = await fetch(`${API_URL}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });
      if (res.status === 401) {
        return current;
      }
      if (!res.ok) {
        return current;
      }
      return await parseAuthResponse(res);
    } catch {
      // Network unreachable: preserve offline session
      return current;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

export async function apiLogout(): Promise<void> {
  try {
    if (navigator.onLine) {
      await fetch(`${API_URL}/api/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    }
  } catch {
    // Ignore offline logout network error; local state + OPFS will still be wiped
  } finally {
    clearStoredSession();
  }
}
