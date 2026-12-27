import { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  Bell,
  Bookmark,
  Brain,
  Briefcase,
  CalendarClock,
  Cpu,
  FileCode2,
  FileText,
  Fingerprint,
  Flame,
  GitBranch,
  GitCompare,
  History,
  LayoutDashboard,
  LogOut,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Route,
  SearchCheck,
  Settings,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Waypoints,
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

type NavColor = 'blue' | 'purple' | 'green' | 'amber' | 'cyan' | 'pink' | 'orange';

interface NavItemConfig {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  color: NavColor;
  showWatchCount?: boolean;
  showUnreadCount?: boolean;
}

const COLOR_CLASSES: Record<
  NavColor,
  {
    activeRow: string;
    activeBar: string;
    iconActive: string;
    iconHover: string;
  }
> = {
  blue: {
    activeRow:
      'bg-blue-50 text-blue-700 shadow-sm dark:bg-blue-500/15 dark:text-sky-300',
    activeBar: 'bg-blue-600 dark:bg-sky-400',
    iconActive: 'text-blue-600 dark:text-sky-400',
    iconHover: 'group-hover:text-blue-600 dark:group-hover:text-sky-400',
  },
  purple: {
    activeRow:
      'bg-purple-50 text-purple-700 shadow-sm dark:bg-purple-500/15 dark:text-purple-300',
    activeBar: 'bg-purple-600 dark:bg-purple-400',
    iconActive: 'text-purple-600 dark:text-purple-400',
    iconHover: 'group-hover:text-purple-600 dark:group-hover:text-purple-400',
  },
  green: {
    activeRow:
      'bg-emerald-50 text-emerald-700 shadow-sm dark:bg-emerald-500/15 dark:text-emerald-300',
    activeBar: 'bg-emerald-600 dark:bg-emerald-400',
    iconActive: 'text-emerald-600 dark:text-emerald-400',
    iconHover: 'group-hover:text-emerald-600 dark:group-hover:text-emerald-400',
  },
  amber: {
    activeRow:
      'bg-amber-50 text-amber-800 shadow-sm dark:bg-amber-500/15 dark:text-amber-300',
    activeBar: 'bg-amber-500 dark:bg-amber-400',
    iconActive: 'text-amber-600 dark:text-amber-400',
    iconHover: 'group-hover:text-amber-600 dark:group-hover:text-amber-400',
  },
  cyan: {
    activeRow:
      'bg-cyan-50 text-cyan-800 shadow-sm dark:bg-cyan-500/15 dark:text-cyan-300',
    activeBar: 'bg-cyan-600 dark:bg-cyan-400',
    iconActive: 'text-cyan-600 dark:text-cyan-400',
    iconHover: 'group-hover:text-cyan-600 dark:group-hover:text-cyan-400',
  },
  pink: {
    activeRow:
      'bg-pink-50 text-pink-700 shadow-sm dark:bg-pink-500/15 dark:text-pink-300',
    activeBar: 'bg-pink-600 dark:bg-pink-400',
    iconActive: 'text-pink-600 dark:text-pink-400',
    iconHover: 'group-hover:text-pink-600 dark:group-hover:text-pink-400',
  },
  orange: {
    activeRow:
      'bg-orange-50 text-orange-700 shadow-sm dark:bg-orange-500/15 dark:text-orange-300',
    activeBar: 'bg-orange-600 dark:bg-orange-400',
    iconActive: 'text-orange-600 dark:text-orange-400',
    iconHover: 'group-hover:text-orange-600 dark:group-hover:text-orange-400',
  },
};

const NAV_GROUPS: { heading: string; items: NavItemConfig[] }[] = [
  {
    heading: 'Investigation',
    items: [
      { to: '/dashboard', label: 'Overview', icon: LayoutDashboard, color: 'blue' },
      { to: '/ai-investigation-assistant', label: 'AI Assistant', icon: Sparkles, color: 'amber' },
      { to: '/investigations', label: 'Investigation Cases', icon: Briefcase, color: 'pink' },
      { to: '/analyze', label: 'Analyze Wallet', icon: SearchCheck, color: 'blue' },
      { to: '/contracts', label: 'Smart Contracts', icon: FileCode2, color: 'amber' },
      { to: '/intelligence-profile', label: 'Intelligence Profile', icon: UserCheck, color: 'cyan' },
      { to: '/wallet-behavioral-fingerprinting', label: 'Behavioral Fingerprinting', icon: Fingerprint, color: 'amber' },
      { to: '/fund-flow', label: 'Fund Flow Tracing', icon: GitBranch, color: 'orange' },
      { to: '/multi-hop-investigation', label: 'Multi-Hop Investigation', icon: Route, color: 'amber' },
      { to: '/suspicious-wallets', label: 'Suspicious Wallet Detection', icon: Network, color: 'pink' },
      { to: '/network-visualization', label: 'Network Visualization', icon: Waypoints, color: 'amber' },
      { to: '/risk-heatmap', label: 'Risk Heatmap', icon: Flame, color: 'amber' },
      { to: '/transactions', label: 'Tx Explorer', icon: ArrowLeftRight, color: 'cyan' },
      { to: '/transaction-timeline', label: 'Transaction Timeline', icon: CalendarClock, color: 'amber' },
      { to: '/wallet-comparison', label: 'Wallet Comparison', icon: GitCompare, color: 'amber' },
    ],
  },
  {
    heading: 'Monitoring & Records',
    items: [
      { to: '/watchlist', label: 'Wallet Watchlist', icon: Bookmark, color: 'green', showWatchCount: true },
      { to: '/notifications', label: 'Notifications', icon: Bell, color: 'amber', showUnreadCount: true },
      { to: '/history', label: 'Analysis History', icon: History, color: 'blue' },
      { to: '/report-center', label: 'Report Center', icon: FileText, color: 'amber' },
      { to: '/evidence-integrity', label: 'Evidence Integrity', icon: ShieldCheck, color: 'amber' },
      { to: '/reports', label: 'Legacy PDF Reports', icon: FileText, color: 'cyan' },
    ],
  },
  {
    heading: 'System & ML',
    items: [
      { to: '/xai', label: 'Explainable AI', icon: Brain, color: 'purple' },
      { to: '/model-evaluation', label: 'ML Performance', icon: Cpu, color: 'purple' },
      { to: '/settings', label: 'Settings', icon: Settings, color: 'blue' },
    ],
  },
];

const SIDEBAR_COLLAPSED_KEY = 'wra_sidebar_collapsed';

export function Sidebar({ open, onClose }: SidebarProps) {
  const { logout } = useAuth();
  const { useDemoMode } = useSettings();
  const { items: watchlistItems } = useWatchlist();
  const { unreadCount } = useNotifications();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
  });

  useEffect(() => {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(collapsed));
  }, [collapsed]);

  const handleLogout = () => {
    logout();
    toast.success('Signed out of workspace');
    navigate('/login');
  };

  const renderSidebarContent = (isCollapsed: boolean, isMobile = false) => (
    <div className="flex h-full flex-col justify-between border-r border-slate-200/90 bg-white dark:border-[#1E2D47] dark:bg-[#0D1526]">
      <div className="flex-1 overflow-y-auto overflow-x-hidden">
        {/* Brand */}
        <div
          className={`flex h-16 items-center border-b border-slate-200/80 dark:border-[#1E2D47] ${
            isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <NavLink
            to="/"
            className="flex items-center gap-2.5 overflow-hidden"
            onClick={onClose}
            title="Wallet Risk Analyzer Home"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 via-sky-500 to-cyan-400 text-white shadow-md shadow-blue-500/25">
              <ShieldCheck className="h-5 w-5" />
            </div>
            {!isCollapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Wallet Risk
                </p>
                <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-blue-600 dark:text-sky-400">
                  Intelligence Suite
                </p>
              </div>
            )}
          </NavLink>

          {isMobile ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sidebar"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1A2640] dark:hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          ) : (
            !isCollapsed && (
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1A2640] dark:hover:text-slate-200"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            )
          )}
        </div>

        {!isMobile && isCollapsed && (
          <div className="flex justify-center border-b border-slate-200/70 py-2 dark:border-[#1E2D47]">
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-[#1A2640] dark:hover:text-sky-400"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Grouped Navigation Links */}
        <nav
          aria-label="Workspace navigation"
          className={`space-y-5 ${isCollapsed ? 'p-2' : 'p-3'}`}
        >
          {NAV_GROUPS.map((group) => (
            <div key={group.heading}>
              {!isCollapsed && (
                <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
                  {group.heading}
                </p>
              )}
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const palette = COLOR_CLASSES[item.color];
                  const showWatchBadge = item.showWatchCount && watchlistItems.length > 0;
                  const showUnreadBadge = item.showUnreadCount && unreadCount > 0;

                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={onClose}
                      title={isCollapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        `group relative flex items-center rounded-xl text-xs font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                          isCollapsed
                            ? 'justify-center px-2 py-2.5'
                            : 'justify-between px-3 py-2'
                        } ${
                          isActive
                            ? `${palette.activeRow} font-semibold`
                            : 'text-slate-600 hover:bg-slate-100/90 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#151F35] dark:hover:text-slate-100'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          {isActive && (
                            <span
                              aria-hidden="true"
                              className={`absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full ${palette.activeBar}`}
                            />
                          )}
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Icon
                              className={`h-4 w-4 shrink-0 transition-colors ${
                                isActive ? palette.iconActive : palette.iconHover
                              }`}
                            />
                            {!isCollapsed && <span className="truncate">{item.label}</span>}
                          </span>

                          {!isCollapsed && showWatchBadge && (
                            <span className="rounded-full border border-emerald-200 bg-emerald-100/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                              {watchlistItems.length}
                            </span>
                          )}
                          {!isCollapsed && showUnreadBadge && (
                            <span className="rounded-full bg-gradient-to-r from-amber-500 to-orange-500 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white shadow-sm">
                              {unreadCount > 99 ? '99+' : unreadCount}
                            </span>
                          )}

                          {isCollapsed && (showWatchBadge || showUnreadBadge) && (
                            <span
                              aria-hidden="true"
                              className={`absolute right-2 top-2 h-2 w-2 rounded-full ${
                                showUnreadBadge ? 'bg-amber-500' : 'bg-emerald-500'
                              }`}
                            />
                          )}
                        </>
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
      <div
        className={`space-y-2.5 border-t border-slate-200/80 dark:border-[#1E2D47] ${
          isCollapsed ? 'p-2.5' : 'p-3.5'
        }`}
      >
        {isCollapsed ? (
          <div
            title={useDemoMode ? 'DEMO MODE active' : 'API MODE active'}
            className="flex items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50 py-2 dark:border-[#1E2D47] dark:bg-[#131E34]"
          >
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                useDemoMode ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
            />
          </div>
        ) : (
          <div
            className={`rounded-xl border p-3 text-xs ${
              useDemoMode
                ? 'border-amber-200/80 bg-gradient-to-br from-amber-50/90 to-white dark:border-amber-500/25 dark:from-amber-950/30 dark:to-[#131E34]'
                : 'border-emerald-200/80 bg-gradient-to-br from-emerald-50/90 to-white dark:border-emerald-500/25 dark:from-emerald-950/30 dark:to-[#131E34]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Data Source</span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  useDemoMode
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    useDemoMode ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                />
                {useDemoMode ? 'DEMO MODE' : 'API MODE'}
              </span>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {useDemoMode
                ? 'Illustrative sample data active. Not live blockchain output.'
                : 'Connected to configured backend endpoint.'}
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={handleLogout}
          title={isCollapsed ? 'Sign Out' : undefined}
          className={`flex w-full items-center rounded-xl py-2 text-xs font-semibold text-slate-600 transition hover:bg-red-500/10 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-slate-400 dark:hover:text-red-400 ${
            isCollapsed ? 'justify-center px-2' : 'gap-2.5 px-3'
          }`}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!isCollapsed && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Static / Collapsible Sidebar */}
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 transition-[width] duration-200 lg:block ${
          collapsed ? 'w-[74px]' : 'w-64'
        }`}
      >
        {renderSidebarContent(collapsed, false)}
      </aside>

      {/* Mobile Drawer */}
      {open && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation drawer"
        >
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px]"
            onClick={onClose}
          />
          <aside className="relative z-10 h-full w-64 max-w-[84vw]">
            {renderSidebarContent(false, true)}
          </aside>
        </div>
      )}
    </>
  );
}
