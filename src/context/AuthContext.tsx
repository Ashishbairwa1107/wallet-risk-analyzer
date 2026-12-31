import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { UserProfile } from '@/types/wallet';
import { ApiError, isApiConfigured, UNAUTHORIZED_EVENT } from '@/services/api';
import {
  fetchCurrentUser,
  loginUser,
  LoginPayload,
  logoutUser,
  registerUser,
  RegisterPayload,
} from '@/services/authService';

interface AuthContextValue {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isDemoSession: boolean;
  canAccessWorkspace: boolean;
  login: (payload: LoginPayload) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  enterDemoWorkspace: () => void;
  logout: () => void;
  updateProfileLocally: (updates: Partial<UserProfile>) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const TOKEN_KEY = 'wra_auth_token';
const USER_KEY = 'wra_user_profile';
const DEMO_SESSION_KEY = 'wra_demo_session';

const DEMO_USER: UserProfile = {
  id: 'demo-researcher',
  fullName: 'Academic Researcher (Demo)',
  email: 'researcher@demo.local',
  role: 'Demo Preview Session',
  organization: 'Academic ML Research',
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(() => {
    const rawUser = localStorage.getItem(USER_KEY);
    if (rawUser) {
      try {
        return JSON.parse(rawUser) as UserProfile;
      } catch {
        return null;
      }
    }
    if (!isApiConfigured()) {
      return DEMO_USER;
    }
    return null;
  });

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return Boolean(localStorage.getItem(TOKEN_KEY));
  });

  const [isDemoSession, setIsDemoSession] = useState<boolean>(() => {
    const saved = localStorage.getItem(DEMO_SESSION_KEY);
    if (saved !== null) return saved === 'true';
    return !isApiConfigured();
  });

  const login = async (payload: LoginPayload) => {
    const res = await loginUser(payload);
    localStorage.setItem(TOKEN_KEY, res.token);
    localStorage.setItem(USER_KEY, JSON.stringify(res.user));
    localStorage.setItem(DEMO_SESSION_KEY, 'false');
    setUser(res.user);
    setIsAuthenticated(true);
    setIsDemoSession(false);
  };

  const register = async (payload: RegisterPayload) => {
    const res = await registerUser(payload);
    localStorage.setItem(TOKEN_KEY, res.token);
    localStorage.setItem(USER_KEY, JSON.stringify(res.user));
    localStorage.setItem(DEMO_SESSION_KEY, 'false');
    setUser(res.user);
    setIsAuthenticated(true);
    setIsDemoSession(false);
  };

  const enterDemoWorkspace = () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.setItem(DEMO_SESSION_KEY, 'true');
    localStorage.setItem(USER_KEY, JSON.stringify(DEMO_USER));
    setUser(DEMO_USER);
    setIsAuthenticated(false);
    setIsDemoSession(true);
  };

  const clearLocalSession = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.setItem(DEMO_SESSION_KEY, 'false');
    setUser(null);
    setIsAuthenticated(false);
    setIsDemoSession(false);
  }, []);

  // Verify existing JWT session against backend on startup
  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!isApiConfigured() || !token) return;

    let active = true;
    fetchCurrentUser()
      .then((profile) => {
        if (!active) return;
        localStorage.setItem(USER_KEY, JSON.stringify(profile));
        setUser(profile);
        setIsAuthenticated(true);
        setIsDemoSession(false);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          clearLocalSession();
        }
      });

    return () => {
      active = false;
    };
  }, [clearLocalSession]);

  // Clear local session when any authenticated API call returns 401
  useEffect(() => {
    const handleUnauthorized = () => {
      clearLocalSession();
    };
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => {
      window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    };
  }, [clearLocalSession]);

  const logout = () => {
    const hadToken = Boolean(localStorage.getItem(TOKEN_KEY));
    if (hadToken && isApiConfigured()) {
      logoutUser().catch(() => {
        // Server revocation best-effort; local credentials cleared below
      });
    }
    clearLocalSession();
  };

  const updateProfileLocally = (updates: Partial<UserProfile>) => {
    setUser((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...updates };
      localStorage.setItem(USER_KEY, JSON.stringify(next));
      return next;
    });
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated,
        isDemoSession,
        canAccessWorkspace: isAuthenticated || isDemoSession,
        login,
        register,
        enterDemoWorkspace,
        logout,
        updateProfileLocally,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
