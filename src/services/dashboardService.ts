import { apiClient, isApiConfigured } from './api';
import {
  DashboardPreferencesResponse,
  DashboardWidgetConfig,
  getDefaultDashboardLayout,
  normalizeDashboardLayout,
} from '@/types/dashboard';

export interface DashboardPreferenceServiceOptions {
  useDemoMode?: boolean;
  userId?: string | null;
}

const LOCAL_PREFS_PREFIX = 'wra_dashboard_prefs_';

function getStorageKey(userId?: string | null): string {
  return `${LOCAL_PREFS_PREFIX}${userId || 'demo'}`;
}

function readLocalPreferences(userId?: string | null): DashboardPreferencesResponse {
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    if (raw) {
      const parsed = JSON.parse(raw) as {
        layout?: unknown;
        updatedAt?: string | null;
      };
      return {
        success: true,
        layout: normalizeDashboardLayout(parsed.layout),
        isDefault: false,
        updatedAt: parsed.updatedAt ?? null,
      };
    }
  } catch {
    // ignore storage read errors and fall back to default
  }

  return {
    success: true,
    layout: getDefaultDashboardLayout(),
    isDefault: true,
    updatedAt: null,
  };
}

function writeLocalPreferences(
  layout: DashboardWidgetConfig[],
  userId?: string | null
): DashboardPreferencesResponse {
  const normalized = normalizeDashboardLayout(layout);
  const updatedAt = new Date().toISOString();
  try {
    localStorage.setItem(
      getStorageKey(userId),
      JSON.stringify({ layout: normalized, updatedAt })
    );
  } catch {
    // ignore storage quota errors
  }

  return {
    success: true,
    layout: normalized,
    isDefault: false,
    updatedAt,
    message: 'Dashboard preferences saved.',
  };
}

function clearLocalPreferences(userId?: string | null): DashboardPreferencesResponse {
  try {
    localStorage.removeItem(getStorageKey(userId));
  } catch {
    // ignore
  }
  return {
    success: true,
    layout: getDefaultDashboardLayout(),
    isDefault: true,
    updatedAt: new Date().toISOString(),
    message: 'Dashboard layout reset to default.',
  };
}

function shouldUseBackend(options: DashboardPreferenceServiceOptions): boolean {
  const hasToken =
    typeof window !== 'undefined' && Boolean(localStorage.getItem('wra_auth_token'));
  return !options.useDemoMode && isApiConfigured() && hasToken;
}

export async function getDashboardPreferences(
  options: DashboardPreferenceServiceOptions = {}
): Promise<DashboardPreferencesResponse> {
  if (shouldUseBackend(options)) {
    const { data } = await apiClient.get<DashboardPreferencesResponse>(
      '/api/dashboard/preferences'
    );
    return {
      success: Boolean(data.success),
      layout: normalizeDashboardLayout(data.layout),
      isDefault: Boolean(data.isDefault),
      updatedAt: data.updatedAt ?? null,
    };
  }

  return readLocalPreferences(options.userId);
}

export async function saveDashboardPreferences(
  layout: DashboardWidgetConfig[],
  options: DashboardPreferenceServiceOptions = {}
): Promise<DashboardPreferencesResponse> {
  const sanitized = normalizeDashboardLayout(layout);

  if (shouldUseBackend(options)) {
    const { data } = await apiClient.put<DashboardPreferencesResponse>(
      '/api/dashboard/preferences',
      { layout: sanitized }
    );
    return {
      success: Boolean(data.success),
      layout: normalizeDashboardLayout(data.layout),
      isDefault: false,
      updatedAt: data.updatedAt ?? new Date().toISOString(),
      message: data.message,
    };
  }

  return writeLocalPreferences(sanitized, options.userId);
}

export async function resetDashboardPreferences(
  options: DashboardPreferenceServiceOptions = {}
): Promise<DashboardPreferencesResponse> {
  if (shouldUseBackend(options)) {
    const { data } = await apiClient.post<DashboardPreferencesResponse>(
      '/api/dashboard/preferences/reset'
    );
    return {
      success: Boolean(data.success),
      layout: normalizeDashboardLayout(data.layout),
      isDefault: true,
      updatedAt: data.updatedAt ?? new Date().toISOString(),
      message: data.message,
    };
  }

  return clearLocalPreferences(options.userId);
}
