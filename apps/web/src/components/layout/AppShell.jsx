import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { Activity, AlertTriangle, BarChart3, Bot, BrainCircuit, Bug, ChevronLeft, ChevronRight, Code2, FolderKanban, GitBranch, KanbanSquare, Layers, LayoutDashboard, LogOut, Rocket, Search, ShieldAlert, ShieldCheck, Sparkles, Users, Wifi, WifiOff, } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/useAuthStore';
import { useJarvisStore } from '@/features/jarvis/JarvisStore.js';
import { useRealtimeEvents } from '@/features/shared/useRealtimeEvents.js';
import { Button } from '@/components/ui/primitives';
import { CommandPalette } from '@/components/layout/CommandPalette';
import { JarvisDrawer } from '@/features/jarvis/JarvisDrawer.jsx';
const NAV_ITEMS = [
    { to: '/', label: 'Command Center', icon: LayoutDashboard, end: true },
    { to: '/projects', label: 'Projects', icon: FolderKanban },
    { to: '/board', label: 'Kanban Board', icon: KanbanSquare },
    { to: '/sprints', label: 'Sprints', icon: Layers },
    { to: '/issues', label: 'Bugs & Issues', icon: Bug },
    { to: '/team', label: 'Team & RBAC', icon: Users },
    { to: '/audit', label: 'Audit Logs', icon: ShieldCheck },
    { to: '/status', label: 'System Status', icon: Activity },
    { to: '/github', label: 'GitHub Intel', icon: GitBranch },
    { to: '/brain', label: 'Company Brain', icon: BrainCircuit },
    { to: '/approvals', label: 'AI Approvals', icon: Bot },
    { to: '/coder', label: 'Dev Workforce', icon: Code2 },
    { to: '/agents', label: 'Agent Monitor', icon: Activity },
    { to: '/incidents', label: 'Incidents', icon: AlertTriangle },
    { to: '/services', label: 'Services & SLOs', icon: Layers },
    { to: '/workflows', label: 'Workflows', icon: Sparkles },
    { to: '/enterprise', label: 'Enterprise', icon: ShieldCheck },
    { to: '/releases', label: 'Releases', icon: Rocket },
    { to: '/security', label: 'Security', icon: ShieldAlert },
    { to: '/analytics', label: 'Analytics', icon: BarChart3 },
    { to: '/predictions', label: 'Forecasts (ML)', icon: Activity },
];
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
    const handleLogout = async () => {
        try {
            await api.post('/api/v1/auth/logout');
        }
        catch {
            // clear locally even if network fails
        }
        clearSession();
    };
    return (<div className="flex h-screen overflow-hidden bg-canvas">
      {/* Sidebar */}
      <aside className={cn('relative flex flex-col border-r border-border-subtle bg-surface/90 backdrop-blur-xl transition-all duration-200', collapsed ? 'w-[72px]' : 'w-60')}>
        <div className="flex h-14 items-center justify-between border-b border-border-subtle px-4">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-accent-indigo to-accent-cyan shadow-glow">
              <Sparkles className="h-4 w-4 text-white"/>
            </div>
            {!collapsed && (<div className="truncate">
                <p className="text-sm font-bold tracking-tight text-white">OpsPilot</p>
                <p className="truncate font-mono text-[10px] text-slate-500">
                  {org?.name ?? 'Enterprise'}
                </p>
              </div>)}
          </div>
          <button onClick={() => setCollapsed((c) => !c)} className="rounded-md p-1 text-slate-500 hover:bg-white/5 hover:text-slate-200" title="Toggle sidebar">
            {collapsed ? <ChevronRight className="h-4 w-4"/> : <ChevronLeft className="h-4 w-4"/>}
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (<NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cn('flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors', isActive
                    ? 'bg-accent-indigo/15 text-white border border-accent-indigo/25'
                    : 'text-slate-400 border border-transparent hover:bg-white/5 hover:text-slate-100')}>
                <Icon className="h-4 w-4 shrink-0"/>
                {!collapsed && (<>
                    <span className="truncate">{item.label}</span>
                    {item.tag && (<span className="ml-auto rounded bg-white/5 px-1.5 py-0.5 font-mono text-[9px] text-slate-500">
                        {item.tag}
                      </span>)}
                  </>)}
              </NavLink>);
        })}
        </nav>

        <div className="border-t border-border-subtle p-3">
          {!collapsed && (<div className="mb-2.5 flex items-center gap-2.5 rounded-lg bg-canvas/70 px-3 py-2 border border-border-subtle">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-indigo/20 text-xs font-semibold text-accent-indigo">
                {user?.name?.charAt(0).toUpperCase() ?? 'U'}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-slate-200">{user?.name}</p>
                <p className="truncate font-mono text-[10px] uppercase text-slate-500">{role}</p>
              </div>
            </div>)}
          <Button variant="ghost" size="sm" className={cn('w-full justify-start', collapsed && 'justify-center px-0')} onClick={() => void handleLogout()}>
            <LogOut className="h-4 w-4"/>
            {!collapsed && <span>Sign out</span>}
          </Button>
        </div>
      </aside>

      {/* Main Content */}
      <div
        style={{ '--jarvis-offset': jarvisOpen ? `${jarvisWidth}px` : '0px' }}
        className="flex min-w-0 flex-1 flex-col transition-[padding-right] duration-200 lg:pr-[var(--jarvis-offset)]"
      >
        <header className="flex h-14 items-center justify-between border-b border-border-subtle bg-surface/60 px-5 backdrop-blur-md">
          <button onClick={() => setCommandOpen(true)} className="flex w-64 items-center gap-2 rounded-lg border border-border-subtle bg-canvas/70 px-3 py-1.5 text-xs text-slate-400 hover:border-border-strong hover:text-slate-200 transition-colors">
            <Search className="h-3.5 w-3.5"/>
            <span>Search commands...</span>
            <kbd className="ml-auto rounded border border-border-subtle bg-white/5 px-1.5 py-0.5 font-mono text-[10px]">
              ⌘K
            </kbd>
          </button>

          <div className="flex items-center gap-3">
            <span className={cn('hidden sm:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px]', socketStatus === 'connected'
            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
            : 'border-slate-600/40 bg-slate-800/40 text-slate-400')}>
              {socketStatus === 'connected' ? (<Wifi className="h-3 w-3"/>) : (<WifiOff className="h-3 w-3"/>)}
              {socketStatus}
            </span>
            <Button variant="cyan" size="sm" onClick={() => setJarvisOpen(true)}>
              <Sparkles className="h-3.5 w-3.5"/>
              JARVIS
            </Button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>

      <CommandPalette />
      <JarvisDrawer />
    </div>);
}
