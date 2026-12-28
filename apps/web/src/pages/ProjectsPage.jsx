import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderKanban, Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';
import { Badge, Button, Card, EmptyState, Input, Modal, Select, Textarea } from '@/components/ui/primitives';
export function ProjectsPage() {
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const setActiveProjectId = useAuthStore((s) => s.setActiveProjectId);
    const [wsModal, setWsModal] = useState(false);
    const [projModal, setProjModal] = useState(false);
    const [wsName, setWsName] = useState('');
    const [wsSlug, setWsSlug] = useState('');
    const [projName, setProjName] = useState('');
    const [projKey, setProjKey] = useState('');
    const [projDesc, setProjDesc] = useState('');
    const [projWsId, setProjWsId] = useState('');
    const [error, setError] = useState(null);
    const { data: workspacesRes } = useQuery({
        queryKey: ['workspaces'],
        queryFn: () => api.get('/api/v1/orgs/workspaces'),
    });
    const { data: projectsRes } = useQuery({
        queryKey: ['projects'],
        queryFn: () => api.get('/api/v1/projects'),
    });
    const workspaces = workspacesRes?.data ?? [];
    const projects = projectsRes?.data ?? [];
    const createWorkspace = useMutation({
        mutationFn: () => api.post('/api/v1/orgs/workspaces', { name: wsName, slug: wsSlug }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['workspaces'] });
            setWsModal(false);
            setWsName('');
            setWsSlug('');
            setError(null);
        },
        onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to create workspace'),
    });
    const createProject = useMutation({
        mutationFn: () => api.post('/api/v1/projects', {
            workspaceId: projWsId || workspaces[0]?._id,
            name: projName,
            key: projKey.toUpperCase(),
            description: projDesc,
        }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['projects'] });
            setProjModal(false);
            setProjName('');
            setProjKey('');
            setProjDesc('');
            setError(null);
        },
        onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to create project'),
    });
    return (<div className="mx-auto max-w-[1520px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#F4F7FB]">Projects & Workspaces</h1>
          <p className="mt-1 text-[15px] text-[#94A3B8]">
            Organize repositories, sprints, and delivery streams inside tenant-isolated workspaces.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Button variant="secondary" onClick={() => setWsModal(true)}>
            <Plus className="h-4 w-4"/>
            New Workspace
          </Button>
          <Button onClick={() => setProjModal(true)} disabled={workspaces.length === 0}>
            <Plus className="h-4 w-4"/>
            New Project
          </Button>
        </div>
      </div>

      {/* Workspaces strip */}
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="text-[13px] font-medium text-[#94A3B8] mr-1">Workspaces:</span>
        {workspaces.map((ws) => (<Badge key={ws._id} className="border-indigo-400/30 bg-indigo-500/12 px-3 py-1 text-[12.5px] text-indigo-200">
            {ws.name}
            <span className="font-mono text-[13px] text-[#94A3B8]">/{ws.slug}</span>
          </Badge>))}
      </div>

      {projects.length === 0 ? (<EmptyState icon={<FolderKanban className="h-6 w-6"/>} title="No projects yet" description="Create your first project with a unique key (e.g., OPS) to start managing sprints and Kanban work items." action={<Button onClick={() => setProjModal(true)}>
              <Plus className="h-4 w-4"/> Create project
            </Button>}/>) : (<div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (<Card key={p._id} className="group flex flex-col cursor-pointer hover:-translate-y-0.5 hover:border-sky-400/40" onClick={() => {
                    setActiveProjectId(p._id);
                    navigate('/board');
                }}>
              <div className="flex items-center justify-between">
                <Badge className="font-mono text-[13px] border-sky-400/35 bg-sky-500/12 text-sky-300">
                  {p.key}
                </Badge>
                <span className="font-mono text-[13px] uppercase text-[#94A3B8]">{p.status}</span>
              </div>
              <h3 className="mt-3.5 text-[17px] font-semibold text-[#F4F7FB] group-hover:text-sky-300 transition-colors">
                {p.name}
              </h3>
              <p className="mt-1.5 line-clamp-2 text-[13.5px] leading-relaxed text-[#94A3B8]">
                {p.description || 'No description provided.'}
              </p>
              <div className="mt-auto pt-5">
                <div className="flex items-center justify-between border-t border-white/[0.08] pt-3.5 font-mono text-[12.5px] text-[#94A3B8]">
                  <span>branch: {p.defaultBranch}</span>
                  <span>{p.nextIssueNumber - 1} {(p.nextIssueNumber - 1) === 1 ? 'issue' : 'issues'}</span>
                </div>
              </div>
            </Card>))}
        </div>)}

      <Modal open={wsModal} onClose={() => setWsModal(false)} title="Create Workspace">
        <form onSubmit={(e) => {
            e.preventDefault();
            createWorkspace.mutate();
        }} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs text-slate-300">Name</label>
            <Input required placeholder="Platform Engineering" value={wsName} onChange={(e) => {
            setWsName(e.target.value);
            setWsSlug(e.target.value
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, ''));
        }}/>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-300">Slug</label>
            <Input required value={wsSlug} onChange={(e) => setWsSlug(e.target.value)}/>
          </div>
          {error && <p className="text-xs text-rose-400">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setWsModal(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={createWorkspace.isPending}>
              Create
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={projModal} onClose={() => setProjModal(false)} title="Create Project">
        <form onSubmit={(e) => {
            e.preventDefault();
            createProject.mutate();
        }} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs text-slate-300">Workspace</label>
            <Select value={projWsId || workspaces[0]?._id || ''} onChange={(e) => setProjWsId(e.target.value)}>
              {workspaces.map((ws) => (<option key={ws._id} value={ws._id}>
                  {ws.name}
                </option>))}
            </Select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="mb-1 block text-xs text-slate-300">Project Name</label>
              <Input required placeholder="Core Platform" value={projName} onChange={(e) => setProjName(e.target.value)}/>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Key</label>
              <Input required maxLength={10} placeholder="OPS" value={projKey} onChange={(e) => setProjKey(e.target.value.toUpperCase())}/>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-300">Description</label>
            <Textarea placeholder="Short scope summary..." value={projDesc} onChange={(e) => setProjDesc(e.target.value)}/>
          </div>
          {error && <p className="text-xs text-rose-400">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setProjModal(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={createProject.isPending}>
              Create Project
            </Button>
          </div>
        </form>
      </Modal>
    </div>);
}
