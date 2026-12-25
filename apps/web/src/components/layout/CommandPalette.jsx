import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Activity, Bug, FolderKanban, GitBranch, KanbanSquare, Layers, LayoutDashboard, Search, ShieldCheck, Sparkles, Users, } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
const COMMANDS = [
    { label: 'Command Center Overview', path: '/', icon: LayoutDashboard, group: 'Navigate' },
    { label: 'Projects & Workspaces', path: '/projects', icon: FolderKanban, group: 'Navigate' },
    { label: 'Kanban Board', path: '/board', icon: KanbanSquare, group: 'Navigate' },
    { label: 'Sprints & Backlog', path: '/sprints', icon: Layers, group: 'Navigate' },
    { label: 'Bugs & Issues', path: '/issues', icon: Bug, group: 'Navigate' },
    { label: 'Team & RBAC', path: '/team', icon: Users, group: 'Navigate' },
    { label: 'Audit Logs', path: '/audit', icon: ShieldCheck, group: 'Governance' },
    { label: 'System Status & Integrations', path: '/status', icon: Activity, group: 'Operations' },
    { label: 'GitHub Intelligence', path: '/github', icon: GitBranch, group: 'Operations' },
    { label: 'Company Brain (RAG)', path: '/brain', icon: Sparkles, group: 'AI' },
    { label: 'AI Approvals Queue', path: '/approvals', icon: ShieldCheck, group: 'AI' },
    { label: 'Autonomous Developer Workforce', path: '/coder', icon: Sparkles, group: 'AI' },
    { label: 'Multi-Agent Workforce Monitor', path: '/agents', icon: Activity, group: 'AI' },
    { label: 'Incidents & SRE', path: '/incidents', icon: Activity, group: 'Operations' },
    { label: 'Service Map & SLOs', path: '/services', icon: Layers, group: 'Operations' },
    { label: 'Workflow Automation Studio', path: '/workflows', icon: Sparkles, group: 'AI' },
    { label: 'Enterprise Intelligence (FinOps / Governance)', path: '/enterprise', icon: ShieldCheck, group: 'Governance' },
    { label: 'Releases', path: '/releases', icon: Layers, group: 'Operations' },
    { label: 'Security Center', path: '/security', icon: ShieldCheck, group: 'Governance' },
    { label: 'Engineering Analytics', path: '/analytics', icon: LayoutDashboard, group: 'Insights' },
    { label: 'Predictive Forecasts (ML)', path: '/predictions', icon: Activity, group: 'Insights' },
];
export function CommandPalette() {
    const open = useAuthStore((s) => s.commandOpen);
    const setOpen = useAuthStore((s) => s.setCommandOpen);
    const setJarvisOpen = useAuthStore((s) => s.setJarvisOpen);
    const [query, setQuery] = useState('');
    const navigate = useNavigate();
    useEffect(() => {
        const onKeyDown = (e) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                setOpen(!open);
            }
            else if (e.key === 'Escape' && open) {
                setOpen(false);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [open, setOpen]);
    const filtered = COMMANDS.filter((c) => c.label.toLowerCase().includes(query.toLowerCase()));
    return (<AnimatePresence>
      {open && (<div className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] px-4">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setOpen(false)}/>
          <motion.div initial={{ opacity: 0, scale: 0.97, y: -10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97, y: -10 }} transition={{ duration: 0.16 }} className="glass-panel relative z-10 w-full max-w-xl overflow-hidden rounded-2xl shadow-2xl">
            <div className="flex items-center gap-3 border-b border-border-subtle px-4 py-3">
              <Search className="h-4 w-4 text-slate-400"/>
              <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Jump to a view or launch JARVIS..." className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"/>
              <kbd className="rounded border border-border-subtle bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                ESC
              </kbd>
            </div>
            <div className="max-h-80 overflow-y-auto p-2">
              <button onClick={() => {
                setOpen(false);
                setJarvisOpen(true);
            }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-accent-cyan hover:bg-accent-cyan/10 transition-colors">
                <Sparkles className="h-4 w-4"/>
                <span className="font-medium">Open JARVIS AI Command Center</span>
                <span className="ml-auto font-mono text-[10px] text-accent-cyan/70">DRAWER</span>
              </button>
              <div className="my-1.5 h-px bg-border-subtle"/>
              {filtered.map((item) => {
                const Icon = item.icon;
                return (<button key={item.path} onClick={() => {
                        navigate(item.path);
                        setOpen(false);
                        setQuery('');
                    }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-slate-200 hover:bg-white/5 transition-colors">
                    <Icon className="h-4 w-4 text-slate-400"/>
                    <span>{item.label}</span>
                    <span className="ml-auto text-[10px] uppercase tracking-wider text-slate-500">
                      {item.group}
                    </span>
                  </button>);
            })}
              {filtered.length === 0 && (<p className="px-3 py-6 text-center text-xs text-slate-500">No matching commands.</p>)}
            </div>
          </motion.div>
        </div>)}
    </AnimatePresence>);
}
