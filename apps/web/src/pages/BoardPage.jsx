import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { KanbanSquare, MessageSquare, Plus, Send, Trash2, X } from 'lucide-react';
import { api } from '@/lib/api';
import { cn, formatRelativeTime, PRIORITY_META, STATUS_META, TYPE_META } from '@/lib/utils';
import { useAuthStore } from '@/store/useAuthStore';
import { Badge, Button, EmptyState, Input, Modal, Select, Textarea } from '@/components/ui/primitives';
const COLUMNS = ['backlog', 'todo', 'in_progress', 'in_review', 'done'];
export function BoardPage() {
    const queryClient = useQueryClient();
    const activeProjectId = useAuthStore((s) => s.activeProjectId);
    const setActiveProjectId = useAuthStore((s) => s.setActiveProjectId);
    const [createOpen, setCreateOpen] = useState(false);
    const [selectedItem, setSelectedItem] = useState(null);
    const [draggedId, setDraggedId] = useState(null);
    const [commentBody, setCommentBody] = useState('');
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [type, setType] = useState('task');
    const [priority, setPriority] = useState('medium');
    const [status, setStatus] = useState('todo');
    const [storyPoints, setStoryPoints] = useState('');
    const { data: projectsRes } = useQuery({
        queryKey: ['projects'],
        queryFn: () => api.get('/api/v1/projects'),
    });
    const projects = projectsRes?.data ?? [];
    const effectiveProjectId = activeProjectId || projects[0]?._id || '';
    const { data: itemsRes } = useQuery({
        queryKey: ['work-items', effectiveProjectId],
        queryFn: () => api.get(`/api/v1/work-items?projectId=${effectiveProjectId}`),
        enabled: Boolean(effectiveProjectId),
    });
    const items = itemsRes?.data ?? [];
    const { data: commentsRes } = useQuery({
        queryKey: ['comments', selectedItem?._id],
        queryFn: () => api.get(`/api/v1/work-items/${selectedItem._id}/comments`),
        enabled: Boolean(selectedItem),
    });
    const comments = commentsRes?.data ?? [];
    const createItem = useMutation({
        mutationFn: () => api.post('/api/v1/work-items', {
            projectId: effectiveProjectId,
            title,
            description,
            type,
            priority,
            status,
            storyPoints: storyPoints ? Number(storyPoints) : null,
        }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['work-items'] });
            setCreateOpen(false);
            setTitle('');
            setDescription('');
            setStoryPoints('');
        },
    });
    const moveItem = useMutation({
        mutationFn: ({ id, nextStatus }) => api.patch(`/api/v1/work-items/${id}`, { status: nextStatus }),
        onSuccess: (res) => {
            void queryClient.invalidateQueries({ queryKey: ['work-items'] });
            if (selectedItem && selectedItem._id === res.data._id) {
                setSelectedItem(res.data);
            }
        },
    });
    const deleteItem = useMutation({
        mutationFn: (id) => api.del(`/api/v1/work-items/${id}`),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['work-items'] });
            setSelectedItem(null);
        },
    });
    const postComment = useMutation({
        mutationFn: () => api.post(`/api/v1/work-items/${selectedItem._id}/comments`, { body: commentBody }),
        onSuccess: () => {
            setCommentBody('');
            void queryClient.invalidateQueries({ queryKey: ['comments', selectedItem?._id] });
        },
    });
    if (projects.length === 0) {
        return (<div className="mx-auto max-w-4xl py-10">
        <EmptyState icon={<KanbanSquare className="h-5 w-5"/>} title="Create a project first" description="Your Kanban board needs at least one project. Head over to Projects to create one."/>
      </div>);
    }
    return (<div className="flex h-full flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#F4F7FB]">Kanban Board</h1>
            <p className="mt-0.5 text-[14.5px] text-[#94A3B8]">
              Drag cards across columns — updates sync live via Socket.IO.
            </p>
          </div>
          <Select className="min-w-[268px] w-auto pr-9 ml-1" value={effectiveProjectId} onChange={(e) => setActiveProjectId(e.target.value)}>
            {projects.map((p) => (<option key={p._id} value={p._id}>
                {p.key} — {p.name}
              </option>))}
          </Select>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4"/>
          New Work Item
        </Button>
      </div>

      {/* Columns */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3.5 md:grid-cols-3 xl:grid-cols-5 overflow-x-auto pb-4">
        {COLUMNS.map((col) => {
            const colItems = items.filter((i) => i.status === col);
            const meta = STATUS_META[col];
            return (<div key={col} onDragOver={(e) => e.preventDefault()} onDrop={() => {
                    if (draggedId) {
                        moveItem.mutate({ id: draggedId, nextStatus: col });
                        setDraggedId(null);
                    }
                }} className="flex min-w-[240px] flex-col rounded-xl border border-white/[0.08] bg-[#0D1119]/90 p-3.5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
              <div className="mb-3.5 flex items-center justify-between px-1">
                <span className="flex items-center gap-2 text-[13.5px] font-semibold text-[#F1F5F9]">
                  <span className={cn('h-2.5 w-2.5 rounded-full', meta.dot)}/>
                  {meta.label}
                </span>
                <span className="rounded-md bg-white/[0.06] px-2 py-0.5 font-mono text-[12px] font-medium text-[#CBD5E1]">
                  {colItems.length}
                </span>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto pr-0.5">
                {colItems.map((item) => (<motion.div layout key={item._id} draggable onDragStart={() => setDraggedId(item._id)} onClick={() => setSelectedItem(item)} className={cn('cursor-pointer rounded-xl border border-white/[0.09] bg-[#141A26] p-3.5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] transition-all hover:border-sky-400/40 hover:-translate-y-0.5', draggedId === item._id && 'opacity-50')}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[12px] font-medium text-[#94A3B8]">{item.issueKey}</span>
                      <Badge className={cn('text-[12px] py-0', PRIORITY_META[item.priority].badge)}>
                        {PRIORITY_META[item.priority].label}
                      </Badge>
                    </div>
                    <p className="mt-2.5 text-[14px] font-medium leading-snug text-[#F4F7FB]">
                      {item.title}
                    </p>
                    <div className="mt-3.5 flex items-center justify-between text-[12px]">
                      <span className={cn('font-semibold uppercase', TYPE_META[item.type].color)}>
                        {TYPE_META[item.type].label}
                      </span>
                      {item.storyPoints != null && (<span className="rounded-md bg-white/[0.06] px-2 py-0.5 font-mono text-[#CBD5E1]">
                          {item.storyPoints} pt
                        </span>)}
                    </div>
                  </motion.div>))}
              </div>
            </div>);
        })}
      </div>

      {/* Create Work Item Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Work Item">
        <form onSubmit={(e) => {
            e.preventDefault();
            createItem.mutate();
        }} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs text-slate-300">Title</label>
            <Input required placeholder="Implement webhook signature verification" value={title} onChange={(e) => setTitle(e.target.value)}/>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-300">Description</label>
            <Textarea placeholder="Acceptance criteria and technical notes..." value={description} onChange={(e) => setDescription(e.target.value)}/>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs text-slate-300">Type</label>
              <Select value={type} onChange={(e) => setType(e.target.value)}>
                <option value="task">Task</option>
                <option value="story">Story</option>
                <option value="bug">Bug</option>
                <option value="epic">Epic</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Priority</label>
              <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Status</label>
              <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                {COLUMNS.map((c) => (<option key={c} value={c}>
                    {STATUS_META[c].label}
                  </option>))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Points</label>
              <Input type="number" min={0} max={100} placeholder="3" value={storyPoints} onChange={(e) => setStoryPoints(e.target.value)}/>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={createItem.isPending}>
              Create
            </Button>
          </div>
        </form>
      </Modal>

      {/* Work Item Detail Drawer */}
      <AnimatePresence>
        {selectedItem && (<div className="fixed inset-0 z-50 flex justify-end">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setSelectedItem(null)}/>
            <motion.aside initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', damping: 28, stiffness: 280 }} className="glass-panel relative z-10 flex h-full w-full max-w-md flex-col border-l border-border-subtle shadow-2xl">
              <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-accent-cyan">{selectedItem.issueKey}</span>
                  <Badge className={PRIORITY_META[selectedItem.priority].badge}>
                    {PRIORITY_META[selectedItem.priority].label}
                  </Badge>
                </div>
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="icon" className="text-rose-400 hover:text-rose-300" onClick={() => deleteItem.mutate(selectedItem._id)} title="Delete item">
                    <Trash2 className="h-4 w-4"/>
                  </Button>
                  <button onClick={() => setSelectedItem(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white">
                    <X className="h-4 w-4"/>
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                <div>
                  <h2 className="text-base font-semibold text-white">{selectedItem.title}</h2>
                  <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-400">
                    {selectedItem.description || 'No description added.'}
                  </p>
                </div>

                <div>
                  <label className="mb-1.5 block text-[12px] font-medium uppercase tracking-wider text-[#94A3B8]">
                    Workflow Status
                  </label>
                  <Select value={selectedItem.status} onChange={(e) => moveItem.mutate({
                id: selectedItem._id,
                nextStatus: e.target.value,
            })}>
                    {COLUMNS.map((c) => (<option key={c} value={c}>
                        {STATUS_META[c].label}
                      </option>))}
                  </Select>
                </div>

                <div className="border-t border-border-subtle pt-4">
                  <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-slate-200">
                    <MessageSquare className="h-3.5 w-3.5 text-slate-400"/>
                    Comments ({comments.length})
                  </div>
                  <div className="space-y-3">
                    {comments.map((c) => (<div key={c._id} className="rounded-lg border border-border-subtle bg-canvas/60 p-3">
                        <div className="flex items-center justify-between text-[12px]">
                          <span className="font-medium text-[#E2E8F0]">{c.authorId?.name}</span>
                          <span className="font-mono text-[#94A3B8]">
                            {formatRelativeTime(c.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1.5 text-[13.5px] text-[#CBD5E1]">{c.body}</p>
                      </div>))}
                  </div>
                </div>
              </div>

              <form onSubmit={(e) => {
                e.preventDefault();
                if (commentBody.trim())
                    postComment.mutate();
            }} className="flex items-center gap-2 border-t border-border-subtle p-4">
                <Input placeholder="Write a comment..." value={commentBody} onChange={(e) => setCommentBody(e.target.value)}/>
                <Button type="submit" size="icon" disabled={postComment.isPending}>
                  <Send className="h-4 w-4"/>
                </Button>
              </form>
            </motion.aside>
          </div>)}
      </AnimatePresence>
    </div>);
}
