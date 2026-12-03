import React, { createContext, useContext, useState } from 'react';
import { RiskThresholds, UserSettings } from '@/types/wallet';
import { DEFAULT_RISK_THRESHOLDS } from '@/utils/formatters';
import { isApiConfigured } from '@/services/api';

interface SettingsContextValue {
  settings: UserSettings;
  useDemoMode: boolean;
  setUseDemoMode: (value: boolean) => void;
  updateSettings: (partial: Partial<UserSettings>) => void;
  updateThresholds: (thresholds: RiskThresholds) => void;
  resetThresholds: () => void;
}

const SETTINGS_KEY = 'wra_user_settings';
const DEMO_MODE_KEY = 'wra_use_demo_mode';

const DEFAULT_SETTINGS: UserSettings = {
  defaultChain: 'ethereum',
  emailNotifications: true,
  highRiskAlerts: true,
  weeklyDigest: false,
  riskThresholds: DEFAULT_RISK_THRESHOLDS,
};

const SettingsContext = createContext<SettingsContextValue | undefined>(undefined);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<UserSettings>(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
      }
    } catch {
      // ignore
    }
    return DEFAULT_SETTINGS;
  });

  const [useDemoMode, setUseDemoModeState] = useState<boolean>(() => {
    const saved = localStorage.getItem(DEMO_MODE_KEY);
    if (saved !== null) return saved === 'true';
    return !isApiConfigured();
  });

  const setUseDemoMode = (value: boolean) => {
    setUseDemoModeState(value);
    localStorage.setItem(DEMO_MODE_KEY, String(value));
  };

  const updateSettings = (partial: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      return next;
    });
  };

  const updateThresholds = (thresholds: RiskThresholds) => {
    updateSettings({ riskThresholds: thresholds });
  };

  const resetThresholds = () => {
    updateSettings({ riskThresholds: DEFAULT_RISK_THRESHOLDS });
  };

  return (
    <SettingsContext.Provider
      value={{
        settings,
        useDemoMode,
        setUseDemoMode,
        updateSettings,
        updateThresholds,
        resetThresholds,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error('useSettings must be used within SettingsProvider');
  }
  return ctx;
}
