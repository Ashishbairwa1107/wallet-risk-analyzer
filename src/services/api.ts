import axios, { AxiosError, AxiosInstance } from 'axios';

const rawBaseUrl = import.meta.env.VITE_API_BASE_URL as string | undefined;
export const API_BASE_URL = rawBaseUrl ? rawBaseUrl.trim().replace(/\/+$/, '') : '';

export function isApiConfigured(): boolean {
  return API_BASE_URL.length > 0;
}

export class ApiError extends Error {
  status?: number;
  isNetworkError: boolean;
  isNotConfigured: boolean;

  constructor(
    message: string,
    options?: { status?: number; isNetworkError?: boolean; isNotConfigured?: boolean }
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = options?.status;
    this.isNetworkError = Boolean(options?.isNetworkError);
    this.isNotConfigured = Boolean(options?.isNotConfigured);
  }
}

export const UNAUTHORIZED_EVENT = 'wra:unauthorized';

export const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL || undefined,
  timeout: 20000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('wra_auth_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<{ detail?: string; message?: string }>) => {
    if (!error.response) {
      return Promise.reject(
        new ApiError(
          'Unable to reach the backend API server. Verify VITE_API_BASE_URL or use Demo Mode.',
          { isNetworkError: true }
        )
      );
    }

    const status = error.response.status;
    const requestUrl = error.config?.url || '';
    const isAuthCredentialRoute =
      requestUrl.includes('/api/auth/login') ||
      requestUrl.includes('/api/auth/register') ||
      requestUrl.includes('/api/auth/change-password');

    if (status === 401 && !isAuthCredentialRoute && typeof window !== 'undefined') {
      const hadToken = Boolean(localStorage.getItem('wra_auth_token'));
      if (hadToken) {
        window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
      }
    }

    const message =
      error.response.data?.detail ||
      error.response.data?.message ||
      `Backend request failed with status ${status}`;

    return Promise.reject(new ApiError(message, { status }));
  }
);
