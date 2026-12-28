import { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Lock, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';
import { Button, Input } from '@/components/ui/primitives';
export function AuthPage() {
    const [mode, setMode] = useState('login');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [name, setName] = useState('');
    const [orgName, setOrgName] = useState('');
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(false);
    const setSession = useAuthStore((s) => s.setSession);
    const handleSubmit = async (e) => {
        e.preventDefault();
        setError(null);
        setLoading(true);
        try {
            if (mode === 'register') {
                const res = await api.post('/api/v1/auth/register', {
                    email,
                    password,
                    name,
                    orgName,
                });
                setSession({
                    accessToken: res.accessToken,
                    user: res.user,
                    org: res.organization ?? null,
                    orgId: res.organization?.id ?? '',
                    role: res.role,
                });
            }
            else {
                const res = await api.post('/api/v1/auth/login', { email, password });
                setSession({
                    accessToken: res.accessToken,
                    user: res.user,
                    orgId: res.orgId ?? '',
                    role: res.role,
                });
            }
        }
        catch (err) {
            setError(err instanceof ApiError ? err.message : 'Unable to reach OpsPilot API');
        }
        finally {
            setLoading(false);
        }
    };
    return (<div className="grid min-h-screen lg:grid-cols-2 bg-canvas">
      {/* Left Hero Panel */}
      <div className="relative hidden lg:flex flex-col justify-between overflow-hidden border-r border-line-subtle p-12 tech-grid bg-void">
        <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-core-cyan/10 blur-3xl"/>

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-sm border border-core-cyan/45 bg-core-cyan/10">
            <Sparkles className="h-4 w-4 text-core-cyan"/>
          </div>
          <div>
            <p className="font-display text-sm font-bold tracking-[0.16em] text-ink-primary">OPSPILOT</p>
            <p className="font-mono text-[13px] uppercase tracking-[0.2em] text-core-cyan">
              JARVIS Intelligence Core
            </p>
          </div>
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <h1 className="font-display text-4xl font-bold leading-tight tracking-tight text-ink-primary">
            Command your entire <span className="text-core-cyan">engineering lifecycle</span> from
            one intelligence core.
          </h1>
          <p className="text-sm leading-relaxed text-ink-secondary">
            Unified projects, sprints, Kanban, GitHub intelligence, strict multi-tenant RBAC, and
            human-approved multi-agent orchestration.
          </p>
          <div className="grid grid-cols-1 gap-2.5 pt-2">
            {[
            { icon: ShieldCheck, text: 'Strict tenant isolation & 7-role RBAC enforcement' },
            { icon: Zap, text: 'Real-time Socket.IO sync across workspaces & boards' },
            { icon: Lock, text: 'Human-in-the-loop approval for consequential AI actions' },
        ].map(({ icon: Icon, text }) => (<div key={text} className="tech-panel flex items-center gap-3 rounded-sm px-4 py-3 text-xs text-ink-secondary">
                <Icon className="h-4 w-4 text-core-cyan shrink-0"/>
                {text}
              </div>))}
          </div>
        </div>

        <p className="relative z-10 font-mono text-[13px] uppercase tracking-[0.14em] text-ink-muted">
          OPSPILOT // MERN + FASTAPI + LANGGRAPH + GEMINI LIVE
        </p>
      </div>

      {/* Right Auth Form */}
      <div className="flex items-center justify-center p-6">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="tech-panel tech-brackets w-full max-w-md rounded-md p-8">
          <div className="mb-6">
            <h2 className="text-xl font-semibold text-white">
              {mode === 'login' ? 'Sign in to OpsPilot' : 'Create your organization'}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {mode === 'login'
            ? 'Access your engineering command center'
            : 'Provision a new tenant workspace with owner permissions'}
            </p>
          </div>

          <div className="mb-5 grid grid-cols-2 rounded-lg border border-border-subtle bg-canvas/70 p-1">
            <button type="button" onClick={() => {
            setMode('login');
            setError(null);
        }} className={`rounded-md py-1.5 text-xs font-medium transition-colors ${mode === 'login' ? 'bg-accent-indigo text-white' : 'text-slate-400 hover:text-white'}`}>
              Sign in
            </button>
            <button type="button" onClick={() => {
            setMode('register');
            setError(null);
        }} className={`rounded-md py-1.5 text-xs font-medium transition-colors ${mode === 'register'
            ? 'bg-accent-indigo text-white'
            : 'text-slate-400 hover:text-white'}`}>
              Register Org
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {mode === 'register' && (<>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Full Name
                  </label>
                  <Input required placeholder="Ada Lovelace" value={name} onChange={(e) => setName(e.target.value)}/>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Organization Name
                  </label>
                  <Input required placeholder="Acme Engineering" value={orgName} onChange={(e) => setOrgName(e.target.value)}/>
                </div>
              </>)}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Email</label>
              <Input type="email" required placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)}/>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Password</label>
              <Input type="password" required minLength={mode === 'register' ? 8 : 1} placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)}/>
            </div>

            {error && (<div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {error}
              </div>)}

            <Button type="submit" size="lg" className="w-full" disabled={loading}>
              {loading
            ? 'Authenticating...'
            : mode === 'login'
                ? 'Sign in'
                : 'Create organization'}
              <ArrowRight className="h-4 w-4"/>
            </Button>
          </form>
        </motion.div>
      </div>
    </div>);
}
