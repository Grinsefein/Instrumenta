import { useSyncExternalStore } from 'react';
import type { UserProfile } from './types';
import { pickColor } from './userProfile';

export interface AuthUser {
  id: string;
  email: string | null;
  username: string | null;
  name: string;
  role: string;
}

export interface AuthState {
  token: string | null;
  user: AuthUser | null;
}

export interface AuthStatus {
  allowRegistration: boolean;
  sso?: { enabled: boolean; providers?: string[] };
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

const TOKEN_KEY = 'workdesk_auth_token_v1';
const USER_KEY = 'workdesk_auth_user_v1';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

function readStoredUser(): AuthUser | null {
  const raw = readStorage(USER_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<AuthUser>;
    if (!parsed || typeof parsed.id !== 'string' || !parsed.id) return null;
    return normalizeAuthUser(parsed);
  } catch {
    return null;
  }
}

function normalizeAuthUser(raw: Partial<AuthUser> | Record<string, unknown> | null | undefined): AuthUser {
  const source = (raw ?? {}) as Record<string, unknown>;
  const email = typeof source.email === 'string' && source.email.trim() ? source.email.trim() : null;
  const username =
    typeof source.username === 'string' && source.username.trim() ? source.username.trim() : null;
  const name =
    typeof source.name === 'string' && source.name.trim()
      ? source.name.trim()
      : typeof source.displayName === 'string' && source.displayName.trim()
        ? source.displayName.trim()
        : username || email || 'User';
  const role = typeof source.role === 'string' && source.role ? source.role : 'user';
  return {
    id: String(source.id ?? ''),
    email,
    username,
    name,
    role,
  };
}

let state: AuthState = {
  token: readStorage(TOKEN_KEY),
  user: readStoredUser(),
};

const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function subscribeAuth(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAuthState(): AuthState {
  return state;
}

export function getAuthSnapshot(): AuthState {
  return state;
}

function setSession(token: string, user: AuthUser): void {
  const normalized = normalizeAuthUser(user);
  state = { token, user: normalized };
  writeStorage(TOKEN_KEY, token);
  writeStorage(USER_KEY, JSON.stringify(normalized));
  emit();
}

export function clearSession(): void {
  if (state.token === null && state.user === null) return;
  state = { token: null, user: null };
  writeStorage(TOKEN_KEY, null);
  writeStorage(USER_KEY, null);
  emit();
}

export function getAuthToken(): string | null {
  return state.token;
}

export function useAuth(): AuthState {
  return useSyncExternalStore(subscribeAuth, getAuthSnapshot, getAuthSnapshot);
}

/** Mirrors the backend's synthetic email for username-only accounts. */
export function syntheticUserEmail(user: AuthUser): string {
  if (user.email) return user.email;
  return `${user.username || user.id}@users.lateinlabs.local`;
}

export function authUserToProfile(user: AuthUser): UserProfile {
  const email = syntheticUserEmail(user);
  return {
    id: user.id,
    name: user.name || user.username || email.split('@')[0] || 'User',
    email,
    color: pickColor(email.toLowerCase()),
  };
}

function isAuthEndpoint(input: RequestInfo | URL): boolean {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  return url.includes('/api/v1/auth/');
}

/**
 * Fetch wrapper that attaches the stored Bearer token when present.
 * If a stale token is rejected with 401 on a non-auth route, the session is
 * cleared and the request is retried once in demo/anonymous mode.
 */
export async function apiFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
  options?: { skipAuthRetry?: boolean },
): Promise<Response> {
  const token = state.token;
  const headers = new Headers(init?.headers);
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(input, { ...init, headers });
  if (
    res.status === 401 &&
    token &&
    !options?.skipAuthRetry &&
    !isAuthEndpoint(input)
  ) {
    clearSession();
    const retryHeaders = new Headers(init?.headers);
    retryHeaders.delete('Authorization');
    return fetch(input, { ...init, headers: retryHeaders });
  }
  return res;
}

async function errorFromResponse(res: Response): Promise<ApiError> {
  let message = `Request failed (${res.status})`;
  let code: string | undefined;
  try {
    const data = (await res.json()) as { error?: unknown; message?: unknown; code?: unknown };
    if (typeof data?.error === 'string' && data.error.trim()) message = data.error;
    else if (typeof data?.message === 'string' && data.message.trim()) message = data.message;
    if (typeof data?.code === 'string') code = data.code;
  } catch {
    // Non-JSON error body
  }
  return new ApiError(message, res.status, code);
}

async function readJson<T>(res: Response): Promise<T> {
  if (!res.ok) throw await errorFromResponse(res);
  return (await res.json()) as T;
}

export async function fetchAuthStatus(): Promise<AuthStatus> {
  const res = await fetch('/api/v1/auth/status');
  const data = await readJson<Partial<AuthStatus>>(res);
  return {
    allowRegistration: data.allowRegistration !== false,
    sso: data.sso,
  };
}

export async function loginAccount(identifier: string, password: string): Promise<AuthUser> {
  const res = await fetch('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: identifier.trim(), password }),
  });
  const data = await readJson<AuthResponse>(res);
  const user = normalizeAuthUser(data.user);
  setSession(data.token, user);
  return user;
}

export async function registerAccount(input: {
  identifier: string;
  password: string;
  name?: string;
}): Promise<AuthUser> {
  const identifier = input.identifier.trim();
  const payload: Record<string, string> = {
    password: input.password,
  };
  if (identifier.includes('@')) payload.email = identifier;
  else payload.username = identifier;
  if (input.name && input.name.trim()) payload.name = input.name.trim();

  const res = await fetch('/api/v1/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await readJson<AuthResponse>(res);
  const user = normalizeAuthUser(data.user);
  setSession(data.token, user);
  return user;
}

export async function logoutAccount(): Promise<void> {
  const token = state.token;
  clearSession();
  if (!token) return;
  try {
    await fetch('/api/v1/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // Logout is best-effort; local session is already cleared.
  }
}

let bootstrapPromise: Promise<void> | null = null;

/** Validates a persisted token against `/api/v1/auth/me` and refreshes the cached user. */
export function bootstrapAuth(): Promise<void> {
  if (bootstrapPromise) return bootstrapPromise;
  bootstrapPromise = (async () => {
    const token = state.token;
    if (!token) return;
    try {
      const res = await fetch('/api/v1/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        if (state.token === token) clearSession();
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { user?: Partial<AuthUser> };
      if (state.token !== token) return;
      const user = normalizeAuthUser(data.user);
      if (!user.id) return;
      state = { token, user };
      writeStorage(USER_KEY, JSON.stringify(user));
      emit();
    } catch {
      // Offline: keep the cached session so local editing continues.
    }
  })();
  return bootstrapPromise;
}
