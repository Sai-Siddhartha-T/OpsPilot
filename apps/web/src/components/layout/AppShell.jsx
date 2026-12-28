import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bot,
  BrainCircuit,
  Bug,
  ChevronLeft,
  ChevronRight,
  Code2,
  FolderKanban,
  GitBranch,
  KanbanSquare,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Radio,
  Rocket,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  WifiOff,
  Workflow,
} from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/useAuthStore';
import { useJarvisStore } from '@/features/jarvis/JarvisStore.js';
import { useRealtimeEvents } from '@/features/shared/useRealtimeEvents.js';
import { CrystalBackdrop } from '@/components/crystal/CrystalBackdrop.jsx';
import { OpsPilotLogo } from '@/components/brand/OpsPilotLogo.jsx';
import { CommandPalette } from '@/components/layout/CommandPalette';
import { JarvisDrawer } from '@/features/jarvis/JarvisDrawer.jsx';

const SPRING = { type: 'spring', stiffness: 380, damping: 30 };

const NAV_GROUPS = [
  {
    label: 'Command',
    items: [{ to: '/', label: 'Command Center', icon: LayoutDashboard, end: true }],
  },
  {
    label: 'Engineering',
    items: [
      { to: '/projects', label: 'Projects', icon: FolderKanban },
      { to: '/board', label: 'Kanban Board', icon: KanbanSquare },
      { to: '/sprints', label: 'Sprints', icon: Layers },
      { to: '/issues', label: 'Bugs & Issues', icon: Bug },
      { to: '/incidents', label: 'Incidents', icon: AlertTriangle },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { to: '/agents', label: 'Agent Monitor', icon: Bot },
      { to: '/traces', label: 'Trace Explorer', icon: Radio },
      { to: '/brain', label: 'Company Brain', icon: BrainCircuit },
      { to: '/predictions', label: 'Forecasts (ML)', icon: Activity },
      { to: '/analytics', label: 'Analytics', icon: BarChart3 },
    ],
  },
  {
    label: 'Development',
    items: [
      { to: '/github', label: 'GitHub Intel', icon: GitBranch },
      { to: '/coder', label: 'Dev Workforce', icon: Code2 },
      { to: '/engineering-evidence', label: 'Engineering Evidence', icon: BarChart3 },
      { to: '/workflows', label: 'Workflows', icon: Workflow },
      { to: '/releases', label: 'Releases', icon: Rocket },
    ],
  },
  {
    label: 'Governance',
    items: [
      { to: '/approvals', label: 'AI Approvals', icon: Sparkles },
      { to: '/team', label: 'Team & RBAC', icon: Users },
      { to: '/audit', label: 'Audit Logs', icon: ShieldCheck },
      { to: '/security', label: 'Security', icon: ShieldAlert },
      { to: '/enterprise', label: 'Enterprise', icon: ShieldCheck },
    ],
  },
  {
    label: 'Infrastructure',
    items: [
      { to: '/services', label: 'Services & SLOs', icon: Layers },
      { to: '/status', label: 'System Status', icon: Activity },
    ],
  },
];

function StatusPill({ label, state }) {
  const isUp = state === 'up' || state === true;
  const isDown = state === 'down' || state === false;
  return (
    <span
      className="crystal-pill inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[13px] font-medium uppercase tracking-[0.04em] text-[#E2E8F0]"
      title={`${label}: ${isUp ? 'operational' : isDown ? 'down' : 'unknown'}`}
    >
      <span
        className={cn(
          'h-1.5 w-1.5 rounded-full',
          isUp
            ? 'bg-emerald-400 shadow-[0_0_8px_#34D399] animate-breathe'
            : isDown
              ? 'bg-rose-400 shadow-[0_0_8px_#FB7185]'
              : 'bg-slate-400'
        )}
      />
      {label}
    </span>
  );
}

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const org = useAuthStore((s) => s.org);
  const role = useAuthStore((s) => s.role);
  const socketStatus = useAuthStore((s) => s.socketStatus);
  const clearSession = useAuthStore((s) => s.clearSession);
  const jarvisOpen = useAuthStore((s) => s.jarvisOpen);
  const setJarvisOpen = useAuthStore((s) => s.setJarvisOpen);
  const setCommandOpen = useAuthStore((s) => s.setCommandOpen);
  const jarvisWidth = useJarvisStore((s) => s.width);

  useRealtimeEvents();

  const { data: readyData, isError: readyError } = useQuery({
    queryKey: ['system', 'ready'],
    queryFn: async () => {
      const res = await fetch('/ready');
      if (!res.ok) return { status: 'degraded', checks: {} };
      return res.json();
    },
    refetchInterval: 30_000,
    retry: false,
  });

  const checks = readyData?.checks || {};
  const apiState = readyError
    ? 'down'
    : readyData?.status === 'ready'
      ? 'up'
      : readyData
        ? 'down'
        : 'unknown';

  const handleLogout = async () => {
    try {
      await api.post('/api/v1/auth/logout');
    } catch {
      // clear locally even if network fails
    }
    clearSession();
  };

  return (
    <div className="relative flex h-screen overflow-hidden bg-[#080B12] text-[#F4F7FB]">
      <CrystalBackdrop />

      {/* Elevated Obsidian Left Navigation Sidebar (Linear / Raycast Style) */}
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? 68 : 248 }}
        transition={SPRING}
        className="app-shell-sidebar relative z-10 hidden shrink-0 flex-col border-r border-white/[0.09] backdrop-blur-xl lg:flex"
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.07] px-3.5">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <OpsPilotLogo size={28} idPrefix="sidebar-opspilot" />
            {!collapsed && (
              <div className="truncate leading-tight">
                <p className="text-[15px] font-semibold tracking-tight text-[#F4F7FB]">OpsPilot</p>
                <p className="truncate text-[13px] font-medium text-[#94A3B8]">
                  {org?.name ?? 'Workspace'}
                </p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-white/[0.07] hover:text-white transition-colors"
            title="Toggle sidebar"
            aria-label="Toggle sidebar"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <div className="relative flex min-h-0 flex-1 flex-col">
          <nav className="flex-1 overflow-y-auto px-3 py-3 pb-6 space-y-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="space-y-0.5">
              {!collapsed && (
                <p className="px-2.5 pb-1 text-[13px] font-semibold tracking-tight text-[#7C8B9F]">
                  {group.label}
                </p>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = item.end
                  ? location.pathname === item.to
                  : location.pathname.startsWith(item.to);
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      'relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[14px] font-medium transition-colors',
                      collapsed && 'justify-center px-0',
                      isActive ? 'text-white' : 'text-[#CBD5E1] hover:bg-white/[0.05] hover:text-white'
                    )}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="active-nav"
                        transition={SPRING}
                        className="absolute inset-0 rounded-lg border border-white/[0.09] bg-white/[0.06] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)]"
                      >
                        <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-sky-400" />
                      </motion.span>
                    )}
                    <Icon
                      className={cn(
                        'relative z-10 h-[17px] w-[17px] shrink-0 transition-colors',
                        isActive ? 'text-sky-300' : 'text-[#8EA0B8]'
                      )}
                      strokeWidth={1.75}
                    />
                    {!collapsed && <span className="relative z-10 truncate">{item.label}</span>}
                  </NavLink>
                );
              })}
            </div>
          ))}
          </nav>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#0C0F16] to-transparent"
          />
        </div>

        {/* Bottom Elevated Profile Row */}
        <div className="border-t border-white/[0.07] p-3">
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)]">
            {!collapsed ? (
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-300/35 bg-sky-500/20 text-[13px] font-semibold text-sky-100">
                    {user?.name?.charAt(0).toUpperCase() ?? 'U'}
                  </div>
                  <div className="min-w-0 leading-tight">
                    <p className="truncate text-[13.5px] font-semibold text-white">
                      {user?.name}
                    </p>
                    <p className="truncate font-mono text-[13px] font-medium uppercase tracking-[0.06em] text-emerald-300">
                      {role}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  title="Sign out"
                  aria-label="Sign out"
                  className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-rose-500/15 hover:text-rose-300 transition-colors"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleLogout()}
                title="Sign out"
                aria-label="Sign out"
                className="flex w-full items-center justify-center py-0.5 text-[#94A3B8] hover:text-rose-300 transition-colors"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </motion.aside>

      {/* Main Content Area */}
      <div
        style={{ '--jarvis-offset': jarvisOpen ? `${jarvisWidth}px` : '0px' }}
        className="relative z-10 flex min-w-0 flex-1 flex-col transition-[padding-right] duration-200 lg:pr-[var(--jarvis-offset)]"
      >
        {/* Elevated Frosted Top Header Bar */}
        <header className="app-shell-topbar flex h-14 shrink-0 items-center justify-between gap-2 border-b border-white/[0.09] px-3 backdrop-blur-xl sm:gap-3 sm:px-5">
          <div className="hidden xl:flex items-center gap-2">
            <StatusPill label="API" state={apiState} />
            <StatusPill label="DB" state={checks.mongodb} />
            <StatusPill label="REDIS" state={checks.redis} />
            <StatusPill label="GH" state={checks.githubAppConfigured} />
            <StatusPill label="AI" state={checks.geminiConfigured} />
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-navigation"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.04] text-[#C5D0DF] transition-colors hover:border-sky-300/30 hover:bg-sky-400/10 hover:text-white lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-white/[0.1] bg-[#121722] px-3 py-2 text-[13px] text-[#94A3B8] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] transition-colors hover:border-white/[0.22] hover:text-white sm:flex-none sm:w-80 sm:gap-2.5 sm:px-3.5 sm:text-[14px] xl:w-96"
          >
            <Search className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span className="truncate">Search or jump to...</span>
            <kbd className="ml-auto hidden rounded-md border border-white/[0.12] bg-white/[0.05] px-1.5 py-0.5 font-mono text-[13px] text-[#CBD5E1] sm:inline-flex">
              ⌘K
            </kbd>
          </button>

          <div className="flex items-center gap-2.5">
            <span
              className={cn(
                'hidden sm:inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] font-medium',
                socketStatus === 'connected'
                  ? 'border-emerald-400/35 bg-emerald-500/12 text-emerald-300'
                  : 'border-white/[0.12] bg-white/[0.04] text-[#94A3B8]'
              )}
            >
              {socketStatus === 'connected' ? (
                <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34D399]" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" />
              )}
              {socketStatus === 'connected' ? 'Live' : 'Offline'}
            </span>

            <button
              type="button"
              onClick={() => setJarvisOpen(!jarvisOpen)}
              aria-label={jarvisOpen ? 'Close JARVIS' : 'Open JARVIS'}
              className="jarvis-btn-glow inline-flex h-9 w-9 shrink-0 items-center justify-center gap-2 rounded-lg sm:h-auto sm:w-auto sm:px-4 sm:py-2 sm:text-[13.5px] sm:font-semibold"
            >
              <Sparkles className="h-4 w-4" strokeWidth={1.75} />
              <span className="hidden sm:inline">{jarvisOpen ? 'Close JARVIS' : 'JARVIS'}</span>
            </button>
          </div>
        </header>

        <main className="hud-canvas min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 xl:p-8">
          <Outlet />
        </main>
      </div>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden" id="mobile-navigation">
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileMenuOpen(false)}
            className="absolute inset-0 bg-black/65 backdrop-blur-sm"
          />
          <nav
            aria-label="Mobile navigation"
            className="app-shell-sidebar relative z-10 flex h-full w-[min(84vw,320px)] flex-col border-r border-white/[0.12] shadow-[24px_0_70px_-30px_rgba(0,0,0,0.95)]"
          >
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] px-4">
              <div className="flex items-center gap-2.5">
                <OpsPilotLogo size={28} idPrefix="mobile-opspilot" />
                <div className="leading-tight">
                  <p className="text-[14px] font-semibold text-white">OpsPilot</p>
                  <p className="text-[13px] text-[#91A0B4]">{org?.name ?? 'Workspace'}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation"
                className="rounded-lg p-2 text-[#9BAAC0] transition-colors hover:bg-white/[0.07] hover:text-white"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
              {NAV_GROUPS.map((group) => (
                <div key={group.label} className="mb-5 space-y-1">
                  <p className="px-2.5 pb-1 text-[13px] font-semibold uppercase tracking-[0.12em] text-[#8EA0B8]">
                    {group.label}
                  </p>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = item.end
                      ? location.pathname === item.to
                      : location.pathname.startsWith(item.to);
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.end}
                        onClick={() => setMobileMenuOpen(false)}
                        className={cn(
                          'flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-medium transition-colors',
                          isActive
                            ? 'border border-sky-300/20 bg-sky-400/[0.1] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                            : 'text-[#B9C6D7] hover:bg-white/[0.05] hover:text-white'
                        )}
                      >
                        <Icon className={cn('h-4 w-4 shrink-0', isActive ? 'text-sky-300' : 'text-[#8292A8]')} />
                        <span>{item.label}</span>
                      </NavLink>
                    );
                  })}
                </div>
              ))}
            </div>
          </nav>
        </div>
      )}

      <CommandPalette />
      <JarvisDrawer />
    </div>
  );
}
