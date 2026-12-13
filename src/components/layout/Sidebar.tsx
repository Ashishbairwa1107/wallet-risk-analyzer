import { NavLink, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  Bell,
  Bookmark,
  Brain,
  Briefcase,
  Cpu,
  FileCode2,
  FileText,
  GitBranch,
  GitCompare,
  History,
  LayoutDashboard,
  LogOut,
  Network,
  SearchCheck,
  Settings,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useSettings } from '@/context/SettingsContext';
import { useWatchlist } from '@/context/WatchlistContext';
import { useNotifications } from '@/context/NotificationContext';
import { toast } from 'sonner';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

const NAV_GROUPS = [
  {
    heading: 'Investigation',
    items: [
      { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
      { to: '/investigations', label: 'Investigation Cases', icon: Briefcase },
      { to: '/analyze', label: 'Analyze Wallet', icon: SearchCheck },
      { to: '/contracts', label: 'Smart Contracts', icon: FileCode2 },
      { to: '/intelligence-profile', label: 'Intelligence Profile', icon: UserCheck },
      { to: '/fund-flow', label: 'Fund Flow Tracing', icon: GitBranch },
      { to: '/suspicious-wallets', label: 'Suspicious Wallet Detection', icon: Network },
      { to: '/transactions', label: 'Tx Explorer', icon: ArrowLeftRight },
      { to: '/compare', label: 'Compare Wallets', icon: GitCompare },
    ],
  },
  {
    heading: 'Monitoring & Records',
    items: [
      { to: '/watchlist', label: 'Wallet Watchlist', icon: Bookmark, showWatchCount: true },
      { to: '/notifications', label: 'Notifications', icon: Bell, showUnreadCount: true },
      { to: '/history', label: 'Analysis History', icon: History },
      { to: '/reports', label: 'PDF Reports', icon: FileText },
    ],
  },
  {
    heading: 'System & ML',
    items: [
      { to: '/xai', label: 'Explainable AI', icon: Brain },
      { to: '/model-evaluation', label: 'ML Performance', icon: Cpu },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

export function Sidebar({ open, onClose }: SidebarProps) {
  const { logout } = useAuth();
  const { useDemoMode } = useSettings();
  const { items: watchlistItems } = useWatchlist();
  const { unreadCount } = useNotifications();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    toast.success('Signed out of workspace');
    navigate('/login');
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between border-r border-slate-200 bg-white dark:border-[#263449] dark:bg-[#111827]">
      <div className="flex-1 overflow-y-auto">
        {/* Brand */}
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5 dark:border-[#263449]">
          <NavLink to="/" className="flex items-center gap-2.5" onClick={onClose}>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#38BDF8]/30 bg-[#38BDF8]/10 text-[#38BDF8]">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-bold leading-tight text-slate-900 dark:text-[#F8FAFC]">
                Wallet Risk
              </p>
              <p className="text-[10px] font-medium text-slate-500 dark:text-[#94A3B8]">
                Analytics Console
              </p>
            </div>
          </NavLink>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close sidebar"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-[#172033] lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Grouped Navigation Links */}
        <nav aria-label="Workspace navigation" className="space-y-5 p-3">
          {NAV_GROUPS.map((group) => (
            <div key={group.heading}>
              <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {group.heading}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={onClose}
                      className={({ isActive }) =>
                        `flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                          isActive
                            ? 'bg-[#38BDF8]/15 text-[#0284C7] dark:bg-[#38BDF8]/15 dark:text-[#38BDF8]'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:bg-[#172033] dark:hover:text-[#F8FAFC]'
                        }`
                      }
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      {'showWatchCount' in item && item.showWatchCount && watchlistItems.length > 0 && (
                        <span className="rounded-full bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-[#0B1120] dark:text-[#94A3B8]">
                          {watchlistItems.length}
                        </span>
                      )}
                      {'showUnreadCount' in item && item.showUnreadCount && unreadCount > 0 && (
                        <span className="rounded-full bg-[#38BDF8]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                          {unreadCount > 99 ? '99+' : unreadCount}
                        </span>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      {/* Bottom status + Logout */}
      <div className="space-y-3 border-t border-slate-200 p-4 dark:border-[#263449]">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-[#263449] dark:bg-[#172033]">
          <div className="flex items-center justify-between">
            <span className="font-medium text-slate-700 dark:text-slate-300">Data Source</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                useDemoMode
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {useDemoMode ? 'DEMO MODE' : 'API MODE'}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-[#94A3B8]">
            {useDemoMode
              ? 'Illustrative sample data active. Not live blockchain output.'
              : 'Connected to configured backend endpoint.'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-red-500/10 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] dark:text-[#94A3B8] dark:hover:text-red-400"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Static Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 lg:block">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {open && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Mobile navigation drawer">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
            onClick={onClose}
          />
          <aside className="relative z-10 h-full w-64 max-w-[82vw]">{sidebarContent}</aside>
        </div>
      )}
    </>
  );
}
