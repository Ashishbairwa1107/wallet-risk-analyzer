import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Menu, Search } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { NotificationDropdown } from '@/components/notifications/NotificationDropdown';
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

  const displayName = user?.fullName ?? 'Guest Researcher';
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'GR';

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Navbar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200/85 bg-white/85 px-4 backdrop-blur-xl dark:border-[#1E2D47] dark:bg-[#0D1526]/85 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open sidebar"
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 shadow-sm transition hover:bg-slate-50 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-300 dark:hover:bg-[#1A2640] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="min-w-0">
              <h1 className="truncate text-base font-bold tracking-tight text-slate-900 dark:text-white sm:text-lg">
                {title}
              </h1>
              {subtitle && (
                <p className="hidden truncate text-xs text-slate-500 dark:text-slate-400 sm:block">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            {/* Quick Search */}
            <form onSubmit={handleQuickSearch} className="relative hidden md:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
              <input
                type="text"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                aria-label="Quick analyze wallet address"
                placeholder="Quick analyze 0x address..."
                className="w-56 rounded-xl border border-slate-200/90 bg-slate-50/90 py-1.5 pl-8 pr-3 font-mono text-xs text-slate-900 placeholder-slate-400 transition focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/15 dark:border-[#263654] dark:bg-[#070D19] dark:text-slate-100 dark:focus:border-sky-400 dark:focus:bg-[#0D1526] lg:w-72"
              />
            </form>

            {/* Notifications */}
            <NotificationDropdown />

            <ThemeToggle />

            {/* Profile */}
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="flex items-center gap-2.5 rounded-xl border border-slate-200/90 bg-white px-2.5 py-1.5 text-left shadow-sm transition hover:border-blue-300 hover:bg-blue-50/40 dark:border-[#263654] dark:bg-[#131E34] dark:hover:border-sky-500/40 dark:hover:bg-[#1A2640]"
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-purple-600 text-[11px] font-bold text-white shadow-sm">
                {initials}
              </div>
              <div className="hidden sm:block">
                <p className="max-w-[130px] truncate text-xs font-semibold text-slate-900 dark:text-white">
                  {displayName}
                </p>
                <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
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
