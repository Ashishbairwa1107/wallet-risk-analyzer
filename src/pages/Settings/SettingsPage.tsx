import React, { useState } from 'react';
import { Bell, Lock, Palette, RotateCcw, Save, Settings, Sliders, User } from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { BlockchainSelector } from '@/components/wallet/BlockchainSelector';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { useTheme } from '@/context/ThemeContext';
import { useAuth } from '@/context/AuthContext';
import { useSettings } from '@/context/SettingsContext';
import { useNotifications } from '@/context/NotificationContext';
import { NotificationPreferences } from '@/types/wallet';
import { changePassword } from '@/services/authService';
import { isApiConfigured } from '@/services/api';
import { validatePassword } from '@/utils/validators';
import { toast } from 'sonner';

export function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { user, updateProfileLocally, isDemoSession } = useAuth();
  const {
    settings,
    useDemoMode,
    setUseDemoMode,
    updateSettings,
    updateThresholds,
    resetThresholds,
  } = useSettings();
  const { preferences, preferencesLoading, savePreferences } = useNotifications();
  const [savingPrefKey, setSavingPrefKey] = useState<keyof NotificationPreferences | null>(null);

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [organization, setOrganization] = useState(user?.organization ?? '');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [lowMax, setLowMax] = useState(settings.riskThresholds.lowMax);
  const [mediumMax, setMediumMax] = useState(settings.riskThresholds.mediumMax);
  const [highMax, setHighMax] = useState(settings.riskThresholds.highMax);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfileLocally({
      fullName: fullName.trim() || 'Academic Researcher',
      organization: organization.trim(),
    });
    toast.success(
      isApiConfigured()
        ? 'Profile settings updated'
        : 'Profile saved locally (backend API not connected)'
    );
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const validNew = validatePassword(newPassword);
    if (!validNew.valid) {
      toast.error(validNew.error ?? 'Invalid new password');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('New passwords do not match.');
      return;
    }
    try {
      await changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success('Password updated successfully');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update password');
    }
  };

  const handleSaveThresholds = (e: React.FormEvent) => {
    e.preventDefault();
    if (lowMax < 5 || mediumMax <= lowMax || highMax <= mediumMax || highMax >= 100) {
      toast.error('Thresholds must satisfy: 5 <= Low < Medium < High < 100');
      return;
    }
    updateThresholds({ lowMax, mediumMax, highMax });
    toast.success('Risk classification thresholds updated');
  };

  const handleResetThresholds = () => {
    resetThresholds();
    setLowMax(29);
    setMediumMax(59);
    setHighMax(79);
    toast.info('Risk thresholds reset to defaults (29 / 59 / 79)');
  };

  return (
    <DashboardLayout
      title="Settings"
      subtitle="Manage profile preferences, theme, configurable risk thresholds, and data mode"
    >
      <div className="mx-auto max-w-4xl space-y-6">
        <ModuleHeader
          icon={Settings}
          badge="Workspace Settings"
          title="Profile, Theme, Thresholds & Alert Preferences"
          description="Configure your researcher profile, light/dark theme, risk classification cutoffs, and notification triggers."
          accent="blue"
        />

        {/* Profile Settings */}
        <form onSubmit={handleSaveProfile} className="wra-card p-6">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
            <User className="h-4 w-4 text-[#38BDF8]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Profile Information
            </h2>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Full Name
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Email Address
              </label>
              <input
                type="email"
                disabled
                value={user?.email ?? 'researcher@demo.local'}
                className="w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-500 dark:border-[#263449] dark:bg-[#0B1120] dark:text-slate-400"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Organization / Lab
              </label>
              <input
                type="text"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="University Blockchain Lab"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Session Status
              </label>
              <input
                type="text"
                disabled
                value={isDemoSession ? 'Demo Workspace Preview' : 'Authenticated Account'}
                className="w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-500 dark:border-[#263449] dark:bg-[#0B1120] dark:text-slate-400"
              />
            </div>
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
            >
              <Save className="h-3.5 w-3.5" />
              Save Profile
            </button>
          </div>
        </form>

        {/* Appearance & Network & Data Mode */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
            <Palette className="h-4 w-4 text-[#14B8A6]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Workspace Preferences
            </h2>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div>
              <span className="mb-2 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Theme Preference
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTheme('dark')}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                    theme === 'dark'
                      ? 'border-[#38BDF8] bg-[#38BDF8]/10 text-[#38BDF8]'
                      : 'border-slate-200 text-slate-600 dark:border-[#263449] dark:text-[#94A3B8]'
                  }`}
                >
                  Dark Mode
                </button>
                <button
                  type="button"
                  onClick={() => setTheme('light')}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                    theme === 'light'
                      ? 'border-[#38BDF8] bg-[#38BDF8]/10 text-[#0284C7]'
                      : 'border-slate-200 text-slate-600 dark:border-[#263449] dark:text-[#94A3B8]'
                  }`}
                >
                  Light Mode
                </button>
              </div>
            </div>

            <div>
              <BlockchainSelector
                label="Default Blockchain Network"
                value={settings.defaultChain}
                onChange={(chain) => {
                  updateSettings({ defaultChain: chain });
                  toast.success(`Default network set to ${chain}`);
                }}
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-[#263449] dark:bg-[#111827] sm:flex-row sm:items-center">
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    Explicit Demo Data Mode
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    {isApiConfigured()
                      ? 'Backend API URL detected. Toggle Demo Mode off to query live endpoints.'
                      : 'No VITE_API_BASE_URL configured. Keep Demo Mode enabled for illustrative previews.'}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={useDemoMode}
                  onChange={(e) => {
                    setUseDemoMode(e.target.checked);
                    toast.info(e.target.checked ? 'Demo Mode enabled' : 'Backend API Mode enabled');
                  }}
                  aria-label="Toggle Demo Mode"
                  className="h-4 w-4 rounded border-slate-300 text-[#38BDF8] focus:ring-[#38BDF8]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Configurable Risk Thresholds */}
        <form
          onSubmit={handleSaveThresholds}
          className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-[#F59E0B]" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Configurable Risk Score Thresholds
              </h2>
            </div>
            <button
              type="button"
              onClick={handleResetThresholds}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#38BDF8]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Defaults
            </button>
          </div>

          <p className="mt-2 text-xs text-slate-500 dark:text-[#94A3B8]">
            Customize upper boundaries for Low, Medium, and High categories (scores above High Max
            classify as Critical).
          </p>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Low Risk Max (0 – X)
              </label>
              <input
                type="number"
                min={5}
                max={80}
                value={lowMax}
                onChange={(e) => setLowMax(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Medium Risk Max
              </label>
              <input
                type="number"
                min={10}
                max={90}
                value={mediumMax}
                onChange={(e) => setMediumMax(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                High Risk Max
              </label>
              <input
                type="number"
                min={20}
                max={99}
                value={highMax}
                onChange={(e) => setHighMax(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              />
            </div>
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
            >
              <Save className="h-3.5 w-3.5" />
              Apply Thresholds
            </button>
          </div>
        </form>

        {/* Notifications */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-[#38BDF8]" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Notification Preferences
              </h2>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
              Disabling a category prevents future notifications without deleting existing ones
            </span>
          </div>

          <div className="mt-4 space-y-3 text-xs">
            {(
              [
                {
                  key: 'analysisCompleted' as const,
                  title: 'Analysis Completed Notifications',
                  desc: 'Create a notification whenever a wallet risk analysis completes and is saved.',
                },
                {
                  key: 'highRisk' as const,
                  title: 'High-Risk Indicator Notifications',
                  desc: 'Alert when an analysis detects High or Critical risk or suspicious behavioral indicators.',
                },
                {
                  key: 'reportGenerated' as const,
                  title: 'Report Generated Notifications',
                  desc: 'Notify after a downloadable PDF wallet risk assessment report is generated.',
                },
              ] as const
            ).map((item) => (
              <label
                key={item.key}
                className="flex cursor-pointer items-center justify-between gap-4 rounded-lg border border-slate-200 p-3 transition hover:border-slate-300 dark:border-[#263449] dark:hover:border-slate-600"
              >
                <div>
                  <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{item.title}</p>
                  <p className="mt-0.5 text-slate-500 dark:text-[#94A3B8]">{item.desc}</p>
                </div>
                <input
                  type="checkbox"
                  disabled={preferencesLoading || savingPrefKey === item.key}
                  checked={preferences[item.key]}
                  onChange={async (e) => {
                    const nextVal = e.target.checked;
                    setSavingPrefKey(item.key);
                    try {
                      await savePreferences({ [item.key]: nextVal });
                      toast.success('Notification preference saved');
                    } catch (err) {
                      toast.error(
                        err instanceof Error ? err.message : 'Failed to update preference'
                      );
                    } finally {
                      setSavingPrefKey(null);
                    }
                  }}
                  aria-label={item.title}
                  className="h-4 w-4 rounded border-slate-300 text-[#38BDF8] focus:ring-[#38BDF8] disabled:opacity-50"
                />
              </label>
            ))}
          </div>
        </div>

        {/* Change Password */}
        <form
          onSubmit={handleChangePassword}
          className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]"
        >
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
            <Lock className="h-4 w-4 text-[#EF4444]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Change Password
            </h2>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Current Password
              </label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                New Password
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Confirm New Password
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              />
            </div>
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              className="rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC] dark:hover:bg-[#1e293b]"
            >
              Update Password
            </button>
          </div>
        </form>
      </div>
    </DashboardLayout>
  );
}
