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
      className="crystal-pill inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] text-slate-100"
      title={`${label}: ${isUp ? 'operational' : isDown ? 'down' : 'unknown'}`}
    >
      <span
        className={cn(
          'h-1.5 w-1.5 rounded-full',
          isUp
            ? 'bg-emerald-400 shadow-[0_0_8px_#34D399] animate-breathe'
            : isDown
              ? 'bg-rose-400 shadow-[0_0_8px_#FB7185]'
              : 'bg-slate-500'
        )}
      />
      {label}
    </span>
  );
}

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false);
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
    <div className="relative flex h-screen overflow-hidden bg-[#020612] text-[#F8FAFC]">
      {/* Living Deep-Space Particle Cloud & Movable OpsPilot Emblem */}
      <CrystalBackdrop showCenterLogo={location.pathname !== '/'} />

      {/* Left Completely See-Through Crystal Navigation Rail */}
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? 64 : 232 }}
        transition={SPRING}
        style={{ backgroundColor: 'rgba(2, 6, 18, 0.08)' }}
        className="relative z-10 flex shrink-0 flex-col border-r border-sky-400/28 shadow-[1px_0_24px_-8px_rgba(56,189,248,0.45)]"
      >
        <div className="flex h-13 items-center justify-between border-b border-sky-400/15 px-3 py-2.5">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <OpsPilotLogo size={30} idPrefix="sidebar-opspilot" />
            {!collapsed && (
              <div className="truncate leading-tight">
                <p className="text-sm font-semibold tracking-wide text-white">OpsPilot</p>
                <p className="truncate font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-sky-200">
                  {org?.name ?? 'CORE'}
                </p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-md p-1 text-slate-400 hover:bg-sky-400/15 hover:text-sky-200 transition-colors"
            title="Toggle sidebar"
            aria-label="Toggle sidebar"
          >
            {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-2 space-y-2.5">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="space-y-0.5">
              {!collapsed && (
                <p className="px-2 pb-0.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-sky-200/80">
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
                      'relative flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13.5px] font-medium transition-colors',
                      collapsed && 'justify-center px-0',
                      isActive ? 'text-white' : 'text-slate-200 hover:text-white'
                    )}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="active-nav"
                        transition={SPRING}
                        className="absolute inset-0 rounded-lg border border-sky-400/45 bg-sky-400/18 shadow-[inset_0_1px_0_rgba(224,242,254,0.4),0_0_20px_-8px_rgba(56,189,248,0.65)]"
                      >
                        <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-sky-300 shadow-[0_0_10px_#38BDF8]" />
                      </motion.span>
                    )}
                    <Icon
                      className={cn(
                        'relative z-10 h-4 w-4 shrink-0 transition-colors',
                        isActive ? 'text-sky-200' : 'text-slate-300'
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

        {/* Bottom Frosted Profile Card */}
        <div className="border-t border-sky-400/15 p-2.5">
          <div className="crystal-card rounded-lg p-2">
            {!collapsed ? (
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-sky-300/35 bg-sky-400/20 text-[10px] font-semibold text-sky-100">
                    {user?.name?.charAt(0).toUpperCase() ?? 'U'}
                  </div>
                  <div className="min-w-0 leading-tight">
                    <p className="truncate text-[13px] font-semibold text-white">
                      {user?.name}
                    </p>
                    <p className="truncate font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-emerald-300">
                      {role}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  title="Sign out"
                  aria-label="Sign out"
                  className="rounded-md p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 transition-colors"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleLogout()}
                title="Sign out"
                aria-label="Sign out"
                className="flex w-full items-center justify-center py-0.5 text-slate-400 hover:text-rose-300 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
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
        {/* Floating Crystal Top Status Bar */}
        <header
          style={{ backgroundColor: 'rgba(2, 6, 18, 0.06)' }}
          className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-sky-400/22 px-4 py-2"
        >
          <div className="hidden xl:flex items-center gap-2">
            <StatusPill label="API" state={apiState} />
            <StatusPill label="DB" state={checks.mongodb} />
            <StatusPill label="REDIS" state={checks.redis} />
            <StatusPill label="GH" state={checks.githubAppConfigured} />
            <StatusPill label="AI" state={checks.geminiConfigured} />
          </div>

          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="crystal-pill flex w-60 sm:w-80 items-center gap-2 rounded-full px-3.5 py-1.5 text-[13px] font-medium text-slate-100"
          >
            <Search className="h-3.5 w-3.5 text-sky-200" strokeWidth={1.75} />
            <span className="truncate">Command Search...</span>
            <kbd className="ml-auto rounded border border-sky-300/35 bg-sky-950/70 px-1.5 py-0.5 font-mono text-[11px] font-medium text-sky-100">
              ⌘K
            </kbd>
          </button>

          <div className="flex items-center gap-2.5">
            <span
              className={cn(
                'hidden sm:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em]',
                socketStatus === 'connected'
                  ? 'border-emerald-400/40 bg-emerald-400/12 text-emerald-200 shadow-[0_0_16px_-6px_rgba(52,211,153,0.65)]'
                  : 'border-sky-300/25 bg-white/[0.06] text-slate-200'
              )}
            >
              {socketStatus === 'connected' ? (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34D399] animate-breathe" />
              ) : (
                <WifiOff className="h-3 w-3" />
              )}
              {socketStatus}
            </span>

            <button
              type="button"
              onClick={() => setJarvisOpen(!jarvisOpen)}
              className="jarvis-btn-glow inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-semibold text-white active:scale-[0.98]"
            >
              <Sparkles className="h-3.5 w-3.5 text-sky-200" strokeWidth={1.75} />
              <span>{jarvisOpen ? 'Core Open' : 'JARVIS'}</span>
            </button>
          </div>
        </header>

        <main className="hud-canvas flex-1 overflow-y-auto p-4 sm:p-6">
          <Outlet />
        </main>
      </div>

      <CommandPalette />
      <JarvisDrawer />
    </div>
  );
}
