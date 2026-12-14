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

let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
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
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `请求失败 (${res.status})`;
    throw new ApiError(message, res.status);
  }

  return data as T;
}

export const api = {
  // Auth
  getAuthStatus: () => request<AuthStatusResponse>('/api/auth/status'),
  setupAdmin: (username: string, password: string) =>
    request<{ token: string; user: AuthUser }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  login: (username: string, password: string) =>
    request<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  register: (username: string, password: string) =>
    request<{ token: string; user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  getMe: () => request<{ user: AuthUser }>('/api/auth/me'),

  // Projects
  listProjects: () => request<{ projects: Project[] }>('/api/projects'),
  createProject: (name: string, type: ProjectType) =>
    request<{ project: Project }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ name, type }),
    }),
  updateProject: (
    id: number,
    patch: Partial<{ name: string; type: ProjectType; status: ProjectStatus }>
  ) =>
    request<{ project: Project }>(`/api/projects/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  resetProjectKey: (id: number) =>
    request<{ project: Project }>(`/api/projects/${id}/reset-key`, {
      method: 'POST',
    }),
  toggleProjectShare: (id: number, enabled: boolean) =>
    request<{ project: Project }>(`/api/projects/${id}/share`, {
      method: 'POST',
      body: JSON.stringify({ enabled }),
    }),
  clearProjectEvents: (id: number) =>
    request<{ deleted: number }>(`/api/projects/${id}/clear-events`, {
      method: 'POST',
    }),
  deleteProject: (id: number) =>
    request<{ deleted: boolean }>(`/api/projects/${id}`, {
      method: 'DELETE',
    }),
  getProjectStats: (id: number, range: StatsRange) =>
    request<ProjectStatsResponse>(`/api/projects/${id}/stats?range=${encodeURIComponent(range)}`),
  getProjectEventDetails: (id: number, eventName: string) =>
    request<{ event_name: string; events: EventDetailItem[] }>(
      `/api/projects/${id}/events/${encodeURIComponent(eventName)}`
    ),

  // Public share
  getPublicShare: (shareToken: string, range: StatsRange) =>
    request<PublicShareResponse>(
      `/api/public/share/${encodeURIComponent(shareToken)}?range=${encodeURIComponent(range)}`
    ),
  getPublicShareEventDetails: (shareToken: string, eventName: string) =>
    request<{ event_name: string; events: EventDetailItem[] }>(
      `/api/public/share/${encodeURIComponent(shareToken)}/events/${encodeURIComponent(eventName)}`
    ),

  // Admin
  getAdminSettings: () => request<SystemSettingsResponse>('/api/admin/settings'),
  updateAdminSettings: (allow_registration: boolean) =>
    request<SystemSettingsResponse>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify({ allow_registration }),
    }),
  listUsers: () => request<{ users: AuthUser[] }>('/api/admin/users'),
  createUser: (username: string, password: string, role: UserRole) =>
    request<{ user: AuthUser }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify({ username, password, role }),
    }),
  deleteUser: (id: number) =>
    request<{ deleted: boolean }>(`/api/admin/users/${id}`, {
      method: 'DELETE',
    }),
};

export async function sendRawIngest(payload: Record<string, unknown>): Promise<{ status: number; body: unknown }> {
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
