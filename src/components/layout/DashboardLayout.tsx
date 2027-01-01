import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { GlobalSearch } from '@/components/search/GlobalSearch';
import { NotificationDropdown } from '@/components/notifications/NotificationDropdown';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { useAuth } from '@/context/AuthContext';

interface DashboardLayoutProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export function DashboardLayout({ title, subtitle, children }: DashboardLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user, isDemoSession } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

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
            {/* Global Search */}
            <GlobalSearch />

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
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          <ErrorBoundary moduleName={title} resetKey={location.pathname} compact>
            {children}
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
