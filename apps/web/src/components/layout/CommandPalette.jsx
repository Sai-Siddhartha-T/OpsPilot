import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Command } from 'cmdk';
import {
  Activity,
  Bot,
  BrainCircuit,
  Bug,
  Code2,
  FolderKanban,
  GitBranch,
  KanbanSquare,
  Layers,
  LayoutDashboard,
  Rocket,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';

const COMMAND_GROUPS = [
  {
    heading: 'AI & Autonomous',
    items: [
      { label: 'Autonomous Developer Workforce', path: '/coder', icon: Code2 },
      { label: 'Multi-Agent Workforce Monitor', path: '/agents', icon: Activity },
      { label: 'Company Brain (RAG)', path: '/brain', icon: BrainCircuit },
      { label: 'AI Approvals Queue (HITL)', path: '/approvals', icon: Bot },
      { label: 'Workflow Automation Studio', path: '/workflows', icon: Sparkles },
    ],
  },
  {
    heading: 'Engineering',
    items: [
      { label: 'Command Center Overview', path: '/', icon: LayoutDashboard },
      { label: 'Projects & Workspaces', path: '/projects', icon: FolderKanban },
      { label: 'Kanban Board', path: '/board', icon: KanbanSquare },
      { label: 'Sprints & Backlog', path: '/sprints', icon: Layers },
      { label: 'Bugs & Issues', path: '/issues', icon: Bug },
      { label: 'GitHub Intelligence', path: '/github', icon: GitBranch },
    ],
  },
  {
    heading: 'Operations & Governance',
    items: [
      { label: 'Incidents & SRE', path: '/incidents', icon: ShieldAlert },
      { label: 'Service Map & SLOs', path: '/services', icon: Layers },
      { label: 'Releases', path: '/releases', icon: Rocket },
      { label: 'Security Center', path: '/security', icon: ShieldCheck },
      { label: 'Predictive Forecasts (ML)', path: '/predictions', icon: Activity },
      { label: 'Enterprise Intelligence', path: '/enterprise', icon: ShieldCheck },
      { label: 'Team & RBAC', path: '/team', icon: Users },
      { label: 'Audit Logs', path: '/audit', icon: ShieldCheck },
      { label: 'System Status', path: '/status', icon: Activity },
    ],
  },
];

export function CommandPalette() {
  const open = useAuthStore((s) => s.commandOpen);
  const setOpen = useAuthStore((s) => s.setCommandOpen);
  const setJarvisOpen = useAuthStore((s) => s.setJarvisOpen);
  const navigate = useNavigate();

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!open);
      } else if (e.key === 'Escape' && open) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[13vh] px-4">
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={() => setOpen(false)}
      />
      <Command
        className="glass-panel relative z-10 w-full max-w-xl overflow-hidden rounded-2xl border border-border-strong shadow-2xl"
        label="OpsPilot Command Palette"
      >
        <div className="flex items-center gap-3 border-b border-border-subtle px-4 py-3">
          <Search className="h-4 w-4 text-slate-400" />
          <Command.Input
            autoFocus
            placeholder="Type a command, jump to a module, or launch JARVIS..."
            className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <kbd className="rounded border border-border-subtle bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
            ESC
          </kbd>
        </div>

        <Command.List className="max-h-96 overflow-y-auto p-2">
          <Command.Empty className="px-3 py-8 text-center text-xs text-slate-500">
            No matching commands found.
          </Command.Empty>

          <Command.Group heading="Quick Actions" className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            <Command.Item
              onSelect={() => {
                setOpen(false);
                setJarvisOpen(true);
              }}
              className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-accent-cyan aria-selected:bg-accent-cyan/15"
            >
              <Sparkles className="h-4 w-4" />
              <span>Open JARVIS AI Command Center</span>
              <span className="ml-auto font-mono text-[10px] opacity-70">DRAWER</span>
            </Command.Item>
          </Command.Group>

          {COMMAND_GROUPS.map((group) => (
            <Command.Group
              key={group.heading}
              heading={group.heading}
              className="mt-2 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500"
            >
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <Command.Item
                    key={item.path}
                    onSelect={() => {
                      navigate(item.path);
                      setOpen(false);
                    }}
                    className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm font-normal text-slate-200 aria-selected:bg-white/10 aria-selected:text-white"
                  >
                    <Icon className="h-4 w-4 text-slate-400" />
                    <span>{item.label}</span>
                  </Command.Item>
                );
              })}
            </Command.Group>
          ))}
        </Command.List>
      </Command>
    </div>
  );
}
