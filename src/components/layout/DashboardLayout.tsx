import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Menu, Search, User } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { useAuth } from '@/context/AuthContext';
import { useSettings } from '@/context/SettingsContext';
import { validateWalletAddress } from '@/utils/validators';
import { toast } from 'sonner';

interface DashboardLayoutProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export function DashboardLayout({ title, subtitle, children }: DashboardLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [quickSearch, setQuickSearch] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const { user, isDemoSession } = useAuth();
  const { settings } = useSettings();
  const navigate = useNavigate();

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickSearch.trim();
    if (!trimmed) return;
    const validation = validateWalletAddress(trimmed, settings.defaultChain);
    if (!validation.valid) {
      toast.error(validation.error ?? 'Invalid wallet address');
      return;
    }
    navigate(`/analyze?address=${encodeURIComponent(trimmed)}&chain=${settings.defaultChain}`);
    setQuickSearch('');
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-[#F8FAFC]">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Navbar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/90 px-4 backdrop-blur-md dark:border-[#263449] dark:bg-[#111827]/90 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open sidebar"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-[#263449] dark:text-[#94A3B8] dark:hover:bg-[#172033] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold text-slate-900 dark:text-[#F8FAFC] sm:text-lg">
                {title}
              </h1>
              {subtitle && (
                <p className="hidden truncate text-xs text-slate-500 dark:text-[#94A3B8] sm:block">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Quick Search */}
            <form onSubmit={handleQuickSearch} className="relative hidden md:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                aria-label="Quick analyze wallet address"
                placeholder="Quick analyze 0x address..."
                className="w-56 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 font-mono text-xs text-slate-900 placeholder-slate-400 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#0B1120] dark:text-[#F8FAFC] lg:w-68"
              />
            </form>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="System notices"
                aria-expanded={notifOpen}
                className="relative rounded-lg border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-100 dark:border-[#263449] dark:bg-[#172033] dark:text-[#94A3B8] dark:hover:bg-[#1e293b]"
              >
                <Bell className="h-4 w-4" />
                <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#38BDF8]" />
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-4 shadow-lg dark:border-[#263449] dark:bg-[#172033]">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-[#263449]">
                    <span className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      System Notices
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-[11px] text-[#38BDF8] hover:underline"
                    >
                      Close
                    </button>
                  </div>
                  <div className="mt-3 space-y-2.5 text-xs text-slate-600 dark:text-[#94A3B8]">
                    <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-[#111827]">
                      <p className="font-medium text-slate-900 dark:text-[#F8FAFC]">
                        Data Source Isolation
                      </p>
                      <p className="mt-0.5">
                        Demo records are strictly separated from live backend API responses.
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-[#111827]">
                      <p className="font-medium text-slate-900 dark:text-[#F8FAFC]">
                        Configurable Risk Thresholds
                      </p>
                      <p className="mt-0.5">
                        Adjust Low/Medium/High boundaries anytime in Settings.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <ThemeToggle />

            {/* Profile */}
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left transition hover:bg-slate-50 dark:border-[#263449] dark:bg-[#172033] dark:hover:bg-[#1e293b]"
            >
              <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#38BDF8]/15 text-[#38BDF8]">
                <User className="h-3.5 w-3.5" />
              </div>
              <div className="hidden sm:block">
                <p className="max-w-[130px] truncate text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  {user?.fullName ?? 'Guest Researcher'}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-[#94A3B8]">
                  {isDemoSession ? 'Demo Workspace' : user?.role ?? 'Researcher'}
                </p>
              </div>
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
