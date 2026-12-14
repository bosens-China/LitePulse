import type {
  AuthStatusResponse,
  AuthUser,
  EventDetailItem,
  Project,
  ProjectStatsResponse,
  ProjectStatus,
  ProjectType,
  PublicShareResponse,
  StatsRange,
  SystemSettingsResponse,
  UserRole,
} from '../../shared/types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const AUTH_TOKEN_STORAGE_KEY = 'litepulse_auth_token';

function readStoredToken(): string | null {
  try {
    return typeof window !== 'undefined'
      ? window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY)
      : null;
  } catch {
    return null;
  }
}

let inMemoryToken: string | null = readStoredToken();

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
  try {
    if (typeof window !== 'undefined') {
      if (token) {
        window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
      } else {
        window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

function getClientTzOffsetMinutes(): number {
  return -new Date().getTimezoneOffset();
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const res = await fetch(path, { ...init, headers });
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const message =
      data &&
      typeof data === 'object' &&
      'error' in data &&
      typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `请求失败 (${res.status})`;
    throw new ApiError(message, res.status);
  }

  return data as T;
}

// Auth
export const getAuthStatus = (signal?: AbortSignal) =>
  request<AuthStatusResponse>('/api/auth/status', { signal });

export const setupAdmin = (username: string, password: string) =>
  request<{ token: string; user: AuthUser }>('/api/auth/setup', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });

export const login = (username: string, password: string) =>
  request<{ token: string; user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });

export const register = (username: string, password: string) =>
  request<{ token: string; user: AuthUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });

export const getMe = (signal?: AbortSignal) =>
  request<{ user: AuthUser }>('/api/auth/me', { signal });

// Projects
export const listProjects = (signal?: AbortSignal) =>
  request<{ projects: Project[] }>('/api/projects', { signal });

export const createProject = (name: string, type: ProjectType) =>
  request<{ project: Project }>('/api/projects', {
    method: 'POST',
    body: JSON.stringify({ name, type }),
  });

export const updateProject = (
  id: number,
  patch: Partial<{ name: string; type: ProjectType; status: ProjectStatus }>
) =>
  request<{ project: Project }>(`/api/projects/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });

export const resetProjectKey = (id: number) =>
  request<{ project: Project }>(`/api/projects/${id}/reset-key`, {
    method: 'POST',
  });

export const toggleProjectShare = (id: number, enabled: boolean) =>
  request<{ project: Project }>(`/api/projects/${id}/share`, {
    method: 'POST',
    body: JSON.stringify({ enabled }),
  });

export const clearProjectEvents = (id: number) =>
  request<{ deleted: number }>(`/api/projects/${id}/clear-events`, {
    method: 'POST',
  });

export const deleteProject = (id: number) =>
  request<{ deleted: boolean }>(`/api/projects/${id}`, {
    method: 'DELETE',
  });

export const getProjectStats = (id: number, range: StatsRange, signal?: AbortSignal) =>
  request<ProjectStatsResponse>(
    `/api/projects/${id}/stats?range=${encodeURIComponent(range)}&tz=${getClientTzOffsetMinutes()}`,
    { signal }
  );

export const getProjectEventDetails = (id: number, eventName: string, signal?: AbortSignal) =>
  request<{ event_name: string; events: EventDetailItem[] }>(
    `/api/projects/${id}/events/${encodeURIComponent(eventName)}`,
    { signal }
  );

// Public share
export const getPublicShare = (shareToken: string, range: StatsRange, signal?: AbortSignal) =>
  request<PublicShareResponse>(
    `/api/public/share/${encodeURIComponent(shareToken)}?range=${encodeURIComponent(range)}&tz=${getClientTzOffsetMinutes()}`,
    { signal }
  );

export const getPublicShareEventDetails = (
  shareToken: string,
  eventName: string,
  signal?: AbortSignal
) =>
  request<{ event_name: string; events: EventDetailItem[] }>(
    `/api/public/share/${encodeURIComponent(shareToken)}/events/${encodeURIComponent(eventName)}`,
    { signal }
  );

// Admin
export const getAdminSettings = (signal?: AbortSignal) =>
  request<SystemSettingsResponse>('/api/admin/settings', { signal });

export const updateAdminSettings = (allow_registration: boolean) =>
  request<SystemSettingsResponse>('/api/admin/settings', {
    method: 'PATCH',
    body: JSON.stringify({ allow_registration }),
  });

export const listUsers = (signal?: AbortSignal) =>
  request<{ users: AuthUser[] }>('/api/admin/users', { signal });

export const createUser = (username: string, password: string, role: UserRole) =>
  request<{ user: AuthUser }>('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify({ username, password, role }),
  });

export const deleteUser = (id: number) =>
  request<{ deleted: boolean }>(`/api/admin/users/${id}`, {
    method: 'DELETE',
  });

// Simulator ingest helper
export async function sendRawIngest(
  payload: Record<string, unknown>
): Promise<{ status: number; body: unknown }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (inMemoryToken) {
    headers['Authorization'] = `Bearer ${inMemoryToken}`;
    headers['X-LitePulse-Simulate'] = '1';
  }
  const res = await fetch('/api/v1/ingest', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}
