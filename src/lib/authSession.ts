import type {
  AbuseReportItem,
  AdminDashboardResponse,
  AdminFamilyGroupSummary,
  AdminSosAlertRecord,
  AdminSystemHealthResponse,
  BackendAuthUser,
  CommunitySafetyReport,
  LanguageCode,
  SafetyReportCategory,
  SafetyReportSeverity,
  SafetyReportStatus,
} from '../types/safecircle';

// Strictly in-memory JWT token storage (never placed in localStorage or sessionStorage)
let inMemoryAccessToken: string | null = null;
let inMemoryRefreshToken: string | null = null;
let inMemoryAccessExpiresAt = 0;
let inMemorySessionUser: BackendAuthUser | null = null;
let sessionExpiredHandler: ((reason?: string) => void) | null = null;

const REMEMBER_IDENTIFIER_KEY = 'safecircle_remembered_login_id';

export function getRememberedIdentifier(): string {
  try {
    return localStorage.getItem(REMEMBER_IDENTIFIER_KEY) || '';
  } catch {
    return '';
  }
}

export function setRememberedIdentifier(identifier: string, remember: boolean): void {
  try {
    if (remember && identifier.trim()) {
      localStorage.setItem(REMEMBER_IDENTIFIER_KEY, identifier.trim());
    } else {
      localStorage.removeItem(REMEMBER_IDENTIFIER_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function registerSessionExpiredHandler(handler: ((reason?: string) => void) | null): void {
  sessionExpiredHandler = handler;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function getSessionUser(): BackendAuthUser | null {
  return inMemorySessionUser;
}

export function setBackendAuthSession(params: {
  user: BackendAuthUser;
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: number;
}): void {
  inMemorySessionUser = params.user;
  inMemoryAccessToken = params.accessToken;
  inMemoryRefreshToken = params.refreshToken;
  inMemoryAccessExpiresAt = params.accessExpiresAt;
}

export function clearBackendAuthSession(): void {
  inMemorySessionUser = null;
  inMemoryAccessToken = null;
  inMemoryRefreshToken = null;
  inMemoryAccessExpiresAt = 0;
}

async function refreshAccessTokenIfNeeded(): Promise<boolean> {
  if (!inMemoryRefreshToken) return false;
  if (inMemoryAccessToken && Date.now() < inMemoryAccessExpiresAt - 15000) {
    return true;
  }
  try {
    const res = await fetch('/api/auth/token/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: inMemoryRefreshToken }),
    });
    if (!res.ok) {
      clearBackendAuthSession();
      sessionExpiredHandler?.('Your session has expired. Please sign in again.');
      return false;
    }
    const data = (await res.json()) as {
      user: BackendAuthUser;
      accessToken: string;
      refreshToken: string;
      accessExpiresAt: number;
    };
    setBackendAuthSession(data);
    return true;
  } catch {
    return false;
  }
}

export class ApiRequestError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T>(
  url: string,
  init: RequestInit = {},
  options: { skipAuth?: boolean } = {}
): Promise<T> {
  if (!options.skipAuth && inMemoryRefreshToken) {
    await refreshAccessTokenIfNeeded();
  }

  const buildHeaders = () => {
    const headers = new Headers(init.headers || {});
    if (!headers.has('Content-Type') && init.body) {
      headers.set('Content-Type', 'application/json');
    }
    if (!options.skipAuth && inMemoryAccessToken) {
      headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
    }
    return headers;
  };

  let res = await fetch(url, { ...init, headers: buildHeaders() });

  if (res.status === 401 && !options.skipAuth && inMemoryRefreshToken) {
    const refreshed = await refreshAccessTokenIfNeeded();
    if (refreshed) {
      res = await fetch(url, { ...init, headers: buildHeaders() });
    }
  }

  const rawText = await res.text().catch(() => '');
  let data = {} as T & { error?: string; message?: string; code?: string };
  if (rawText) {
    try {
      data = JSON.parse(rawText) as T & { error?: string; message?: string; code?: string };
    } catch {
      // Non-JSON response body
    }
  }

  if (!res.ok) {
    if (res.status === 401 && !options.skipAuth) {
      clearBackendAuthSession();
      sessionExpiredHandler?.(data.error || 'Session expired. Please sign in again.');
    } else if (res.status === 403 && data.code === 'ACCOUNT_DEACTIVATED') {
      clearBackendAuthSession();
      sessionExpiredHandler?.(data.error || 'Account deactivated by administrator.');
    }

    const fallbackMessage =
      res.status === 403
        ? 'Access restricted (403). Administrator accounts must sign in through the Admin Login portal.'
        : `Request failed (${res.status})`;

    const errMsg = data.error || data.message || fallbackMessage;
    throw new ApiRequestError(errMsg, res.status, data.code);
  }

  return data;
}

export async function fetchAdminStatus(): Promise<{
  configured: boolean;
  adminEmail: string;
  managedByEnv: boolean;
}> {
  return apiFetch('/api/auth/admin/status', { method: 'GET' }, { skipAuth: true });
}

export async function setupAdminPassword(params: {
  email: string;
  password: string;
  confirmPassword: string;
}): Promise<BackendAuthUser> {
  const data = await apiFetch<{
    user: BackendAuthUser;
    accessToken: string;
    refreshToken: string;
    accessExpiresAt: number;
  }>(
    '/api/auth/admin/setup',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    { skipAuth: true }
  );
  setBackendAuthSession(data);
  return data.user;
}

export async function loginAdmin(email: string, password: string): Promise<BackendAuthUser> {
  const data = await apiFetch<{
    user: BackendAuthUser;
    accessToken: string;
    refreshToken: string;
    accessExpiresAt: number;
  }>(
    '/api/auth/admin/login',
    {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    },
    { skipAuth: true }
  );
  setBackendAuthSession(data);
  return data.user;
}

export async function changeAdminPassword(params: {
  current_password: string;
  new_password: string;
  confirm_password: string;
}): Promise<{ ok: boolean; message: string }> {
  return apiFetch('/api/auth/admin/change-password', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function registerNormalUser(params: {
  full_name: string;
  email: string;
  phone_number: string;
  password: string;
  confirm_password: string;
  preferred_language: LanguageCode;
  accepted_terms: boolean;
}): Promise<BackendAuthUser> {
  const data = await apiFetch<{
    user: BackendAuthUser;
    accessToken: string;
    refreshToken: string;
    accessExpiresAt: number;
  }>(
    '/api/auth/user/register',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    { skipAuth: true }
  );
  setBackendAuthSession(data);
  return data.user;
}

export async function loginNormalUser(identifier: string, password: string): Promise<BackendAuthUser> {
  const data = await apiFetch<{
    user: BackendAuthUser;
    accessToken: string;
    refreshToken: string;
    accessExpiresAt: number;
  }>(
    '/api/auth/user/login',
    {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    },
    { skipAuth: true }
  );
  setBackendAuthSession(data);
  return data.user;
}

export async function syncFirebaseUserToBackend(params: {
  firebaseIdToken: string;
  phoneNumber?: string;
  preferredLanguage?: LanguageCode;
}): Promise<BackendAuthUser> {
  const data = await apiFetch<{
    user: BackendAuthUser;
    accessToken: string;
    refreshToken: string;
    accessExpiresAt: number;
  }>(
    '/api/auth/firebase-sync',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    { skipAuth: true }
  );
  setBackendAuthSession(data);
  return data.user;
}

export async function requestForgotPassword(email: string): Promise<{ ok: boolean; message: string }> {
  return apiFetch(
    '/api/auth/forgot-password',
    {
      method: 'POST',
      body: JSON.stringify({ email }),
    },
    { skipAuth: true }
  );
}

export async function confirmResetPassword(params: {
  email: string;
  reset_code: string;
  new_password: string;
  confirm_password: string;
}): Promise<{ ok: boolean; message: string }> {
  return apiFetch(
    '/api/auth/reset-password',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    { skipAuth: true }
  );
}

export async function fetchCurrentAuthUser(): Promise<BackendAuthUser> {
  const res = await apiFetch<{ user: BackendAuthUser }>('/api/auth/me', { method: 'GET' });
  inMemorySessionUser = res.user;
  return res.user;
}

export async function logoutBackendSession(): Promise<void> {
  const access = inMemoryAccessToken;
  const refresh = inMemoryRefreshToken;
  clearBackendAuthSession();
  if (!access && !refresh) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(access ? { Authorization: `Bearer ${access}` } : {}),
      },
      body: JSON.stringify({ refreshToken: refresh }),
    });
  } catch {
    // Ignore network failures on logout cleanup
  }
}

// Admin-only APIs
export async function fetchAdminDashboard(): Promise<AdminDashboardResponse> {
  return apiFetch('/api/admin/dashboard', { method: 'GET' });
}

export async function fetchAdminUsers(params?: {
  q?: string;
  status?: 'all' | 'active' | 'inactive' | 'verified';
}): Promise<{ users: BackendAuthUser[]; total: number }> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set('q', params.q);
  if (params?.status) qs.set('status', params.status);
  const queryStr = qs.toString();
  return apiFetch(`/api/admin/users${queryStr ? `?${queryStr}` : ''}`, { method: 'GET' });
}

export async function fetchAdminUserDetail(id: string): Promise<{
  user: BackendAuthUser;
  summary: {
    familyGroupCount: number;
    sosAlertCount: number;
    abuseReportsCount: number;
  };
}> {
  return apiFetch(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'GET' });
}

export async function updateAdminUserStatus(
  id: string,
  updates: { is_active?: boolean; is_verified?: boolean }
): Promise<{ user: BackendAuthUser }> {
  return apiFetch(`/api/admin/users/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
}

export async function fetchAdminFamilyGroups(): Promise<{
  groups: AdminFamilyGroupSummary[];
  abuseReports: AbuseReportItem[];
}> {
  return apiFetch('/api/admin/family-groups', { method: 'GET' });
}

export async function updateAdminAbuseReport(
  id: string,
  payload: {
    status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
    resolutionNote?: string;
    deactivateReportedUser?: boolean;
  }
): Promise<{ report: AbuseReportItem }> {
  return apiFetch(`/api/admin/abuse-reports/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function fetchAdminSosAlerts(): Promise<{ alerts: AdminSosAlertRecord[] }> {
  return apiFetch('/api/admin/sos-alerts', { method: 'GET' });
}

export async function fetchAdminSystemHealth(): Promise<AdminSystemHealthResponse> {
  return apiFetch('/api/admin/system-health', { method: 'GET' });
}

export async function submitUserAbuseReport(payload: {
  reportedUserId?: string;
  reportedEmail?: string;
  groupId?: string;
  groupName?: string;
  reason: string;
}): Promise<{ report: AbuseReportItem }> {
  return apiFetch('/api/user/abuse-reports', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function syncUserTelemetryCounts(payload: {
  activeGroupCount: number;
  activeSharingCount: number;
  activeJourneyCount: number;
  activeSosCount: number;
  notificationCount: number;
}): Promise<void> {
  if (!inMemoryAccessToken || inMemorySessionUser?.role !== 'USER') return;
  try {
    await apiFetch('/api/user/telemetry-sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-blocking telemetry sync
  }
}

// Community Safety Reports APIs (Authenticated Normal Users)
export async function fetchCommunitySafetyReports(): Promise<{
  reports: CommunitySafetyReport[];
}> {
  return apiFetch('/api/user/safety-reports', { method: 'GET' });
}

export async function createCommunitySafetyReport(payload: {
  title: string;
  description: string;
  category: SafetyReportCategory;
  severity: SafetyReportSeverity;
  locationLabel: string;
  scope: 'community' | 'family';
  groupId?: string;
}): Promise<{ report: CommunitySafetyReport }> {
  return apiFetch('/api/user/safety-reports', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function toggleConfirmSafetyReport(
  id: string
): Promise<{ report: CommunitySafetyReport }> {
  return apiFetch(`/api/user/safety-reports/${encodeURIComponent(id)}/confirm`, {
    method: 'POST',
  });
}

export async function resolveOwnSafetyReport(
  id: string
): Promise<{ report: CommunitySafetyReport }> {
  return apiFetch(`/api/user/safety-reports/${encodeURIComponent(id)}/resolve`, {
    method: 'PATCH',
  });
}

// Admin Moderation APIs for Community Safety Reports
export async function fetchAdminSafetyReports(): Promise<{
  reports: CommunitySafetyReport[];
}> {
  return apiFetch('/api/admin/safety-reports', { method: 'GET' });
}

export async function moderateAdminSafetyReport(
  id: string,
  payload: {
    status: SafetyReportStatus;
    adminNote?: string;
  }
): Promise<{ report: CommunitySafetyReport }> {
  return apiFetch(`/api/admin/safety-reports/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

