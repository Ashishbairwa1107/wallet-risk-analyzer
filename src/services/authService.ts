import { apiClient, ApiError, isApiConfigured } from './api';
import { UserProfile } from '@/types/wallet';

export interface LoginPayload {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface RegisterPayload {
  fullName: string;
  email: string;
  password: string;
}

export interface AuthResponse {
  token: string;
  user: UserProfile;
}

export async function loginUser(payload: LoginPayload): Promise<AuthResponse> {
  if (!isApiConfigured()) {
    throw new ApiError(
      'Authentication backend is not connected (VITE_API_BASE_URL is not configured). Use Demo Workspace Preview to explore the dashboard without signing in.',
      { isNotConfigured: true }
    );
  }
  const { data } = await apiClient.post<AuthResponse>('/api/auth/login', payload);
  return data;
}

export async function registerUser(payload: RegisterPayload): Promise<AuthResponse> {
  if (!isApiConfigured()) {
    throw new ApiError(
      'Registration backend is not connected (VITE_API_BASE_URL is not configured). Account creation requires a live backend endpoint.',
      { isNotConfigured: true }
    );
  }
  const { data } = await apiClient.post<AuthResponse>('/api/auth/register', payload);
  return data;
}

export async function changePassword(payload: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  if (!isApiConfigured()) {
    throw new ApiError(
      'Password updates require a connected authentication backend (VITE_API_BASE_URL).',
      { isNotConfigured: true }
    );
  }
  await apiClient.post('/api/auth/change-password', payload);
}
