import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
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
  Wifi,
  WifiOff,
  Workflow,
} from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/useAuthStore';
import { useJarvisStore } from '@/features/jarvis/JarvisStore.js';
import { useRealtimeEvents } from '@/features/shared/useRealtimeEvents.js';
import { Button } from '@/components/ui/primitives';
import { CommandPalette } from '@/components/layout/CommandPalette';
import { JarvisDrawer } from '@/features/jarvis/JarvisDrawer.jsx';

const NAV_GROUPS = [
  {
    label: 'Command',
    items: [
      { to: '/', label: 'Command Center', icon: LayoutDashboard, end: true },
    ],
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

function StatusDot({ label, state }) {
  const colorClass =
    state === 'up' || state === true
      ? 'bg-core-mint shadow-[0_0_8px_rgba(85,230,193,0.7)]'
      : state === 'down' || state === false
        ? 'bg-core-red shadow-[0_0_8px_rgba(255,82,99,0.7)]'
        : 'bg-ink-muted';
  return (
    <span
      className="inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-ink-secondary"
      title={`${label}: ${state === true ? 'configured' : state === false ? 'unconfigured' : state || 'unknown'}`}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', colorClass)} />
      {label}
    </span>
  );
}

function OpsPilotEmblem() {
  return (
    <svg viewBox="0 0 28 28" className="h-5 w-5" fill="none" aria-hidden="true">
      <circle cx="14" cy="14" r="11" stroke="#35D7FF" strokeWidth="1.2" strokeOpacity="0.65" strokeDasharray="12 5" />
      <circle cx="14" cy="14" r="6.5" stroke="#8AE7FF" strokeWidth="1.4" />
      <circle cx="14" cy="14" r="2.2" fill="#35D7FF" />
    </svg>
  );
}

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false);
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

  // Real live readiness telemetry (never hardcoded green)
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
  const apiState = readyError ? 'down' : readyData?.status === 'ready' ? 'up' : readyData ? 'down' : 'unknown';

  const handleLogout = async () => {
    try {
      await api.post('/api/v1/auth/logout');
    } catch {
      // clear locally even if network fails
    }
    clearSession();
  };

  return (
    <div className="flex h-screen overflow-hidden bg-canvas text-ink-primary">
      {/* Left Navigation Rail */}
      <aside
        className={cn(
          'relative flex shrink-0 flex-col border-r border-line-subtle bg-void/95 transition-all duration-200',
          collapsed ? 'w-[60px]' : 'w-[228px]'
        )}
      >
        <div className="flex h-12 items-center justify-between border-b border-line-subtle px-3">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-core-cyan/35 bg-core-cyan/10">
              <OpsPilotEmblem />
            </div>
            {!collapsed && (
              <div className="truncate leading-tight">
                <p className="font-display text-xs font-bold tracking-[0.14em] text-ink-primary">
                  OPSPILOT
                </p>
                <p className="truncate font-mono text-[9px] uppercase tracking-[0.16em] text-core-cyan/80">
                  {org?.name ?? 'CORE'} // OS
                </p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-sm p-1 text-ink-secondary hover:bg-core-cyan/10 hover:text-core-cyan"
            title="Toggle navigation rail"
            aria-label="Toggle navigation rail"
          >
            {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-2.5 space-y-3">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="space-y-0.5">
              {!collapsed && (
                <p className="px-2 pb-1 font-mono text-[9px] uppercase tracking-[0.18em] text-ink-muted">
                  {group.label}
                </p>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    title={collapsed ? item.label : undefined}
                    className={({ isActive }) =>
                      cn(
                        'group relative flex items-center gap-2.5 rounded-sm px-2 py-1.5 text-xs transition-colors',
                        collapsed && 'justify-center px-0',
                        isActive
                          ? 'bg-core-cyan/12 text-core-ice border border-core-cyan/40 shadow-[inset_2px_0_0_#35D7FF]'
                          : 'border border-transparent text-ink-secondary hover:bg-core-cyan/[0.06] hover:text-ink-primary'
                      )
                    }
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    {!collapsed && <span className="truncate font-medium">{item.label}</span>}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="border-t border-line-subtle p-2.5">
          {!collapsed && (
            <div className="mb-2 flex items-center gap-2 rounded-sm border border-line-subtle bg-canvas/80 px-2.5 py-1.5">
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-sm border border-core-cyan/30 bg-core-cyan/10 font-mono text-[10px] font-semibold text-core-cyan">
                {user?.name?.charAt(0).toUpperCase() ?? 'U'}
              </div>
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-[11px] font-medium text-ink-primary">{user?.name}</p>
                <p className="truncate font-mono text-[9px] uppercase tracking-[0.14em] text-core-mint">
                  {role}
                </p>
              </div>
            </div>
          )}
          <Button
            variant="ghost"
            size="sm"
            className={cn('w-full justify-start', collapsed && 'justify-center px-0')}
            onClick={() => void handleLogout()}
          >
            <LogOut className="h-3.5 w-3.5" />
            {!collapsed && <span>Disconnect</span>}
          </Button>
        </div>
      </aside>

      {/* Main Content Area — reserves desktop width for JARVIS drawer */}
      <div
        style={{ '--jarvis-offset': jarvisOpen ? `${jarvisWidth}px` : '0px' }}
        className="flex min-w-0 flex-1 flex-col transition-[padding-right] duration-200 lg:pr-[var(--jarvis-offset)]"
      >
        {/* Top Global Command Strip */}
        <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-line-subtle bg-void/90 px-4">
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="flex w-56 sm:w-64 items-center gap-2 rounded-sm border border-line-subtle bg-canvas/80 px-2.5 py-1 text-[11px] text-ink-secondary hover:border-core-cyan/40 hover:text-ink-primary transition-colors"
          >
            <Search className="h-3 w-3 text-core-cyan/80" />
            <span className="truncate font-mono text-[10px] tracking-wider uppercase">
              Command Search
            </span>
            <kbd className="ml-auto rounded-sm border border-line-subtle bg-surface px-1 py-0.5 font-mono text-[9px] text-ink-muted">
              ⌘K
            </kbd>
          </button>

          {/* Live System Telemetry Strip */}
          <div className="hidden xl:flex items-center gap-4 border-x border-line-subtle px-4">
            <StatusDot label="API" state={apiState} />
            <StatusDot label="DB" state={checks.mongodb} />
            <StatusDot label="REDIS" state={checks.redis} />
            <StatusDot label="GH" state={checks.githubAppConfigured} />
            <StatusDot label="AI" state={checks.geminiConfigured} />
          </div>

          <div className="flex items-center gap-2">
            <span
              className={cn(
                'hidden sm:inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em]',
                socketStatus === 'connected'
                  ? 'border-core-mint/35 bg-core-mint/10 text-core-mint'
                  : 'border-line-subtle bg-surface text-ink-muted'
              )}
            >
              {socketStatus === 'connected' ? (
                <Wifi className="h-2.5 w-2.5" />
              ) : (
                <WifiOff className="h-2.5 w-2.5" />
              )}
              {socketStatus}
            </span>
            <Button variant="cyan" size="sm" onClick={() => setJarvisOpen(!jarvisOpen)}>
              <Sparkles className="h-3 w-3" />
              <span className="font-mono text-[10px] uppercase tracking-[0.14em]">
                {jarvisOpen ? 'Core Open' : 'JARVIS'}
              </span>
            </Button>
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
