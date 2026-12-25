import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Plus, Send } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, Input, Modal, Select, Textarea } from '@/components/ui/primitives';

const SEV_STYLE = {
  sev1: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  sev2: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  sev3: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  sev4: 'border-slate-500/40 bg-slate-500/15 text-slate-300',
};

export function IncidentsPage() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [severity, setSeverity] = useState('sev2');
  const [summary, setSummary] = useState('');
  const [noteById, setNoteById] = useState({});
  const [error, setError] = useState(null);

  const { data: res } = useQuery({
    queryKey: ['ops', 'incidents'],
    queryFn: () => api.get('/api/v1/ops/incidents'),
  });
  const incidents = res?.data ?? [];

  const createMutation = useMutation({
    mutationFn: () => api.post('/api/v1/ops/incidents', { title, severity, summary }),
    onSuccess: () => {
      setOpen(false);
      setTitle('');
      setSummary('');
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['ops', 'incidents'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to create incident'),
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status }) => api.patch(`/api/v1/ops/incidents/${id}`, { status }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['ops', 'incidents'] }),
  });

  const addTimeline = useMutation({
    mutationFn: ({ id, message }) => api.post(`/api/v1/ops/incidents/${id}/timeline`, { message }),
    onSuccess: (_r, vars) => {
      setNoteById((prev) => ({ ...prev, [vars.id]: '' }));
      void queryClient.invalidateQueries({ queryKey: ['ops', 'incidents'] });
    },
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Incidents & SRE</h1>
          <p className="mt-1 text-sm text-slate-400">
            Track active outages, severity escalation, timelines, and resolution status.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> Declare Incident
        </Button>
      </div>

      {incidents.length === 0 ? (
        <EmptyState
          icon={<AlertTriangle className="h-5 w-5" />}
          title="All systems quiet"
          description="No incidents declared in this organization. Use 'Declare Incident' to start a live SRE timeline."
        />
      ) : (
        <div className="space-y-4">
          {incidents.map((inc) => (
            <Card key={inc._id} className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge className={`uppercase font-mono ${SEV_STYLE[inc.severity] || ''}`}>
                      {inc.severity}
                    </Badge>
                    <h3 className="text-base font-semibold text-white">{inc.title}</h3>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{inc.summary || 'No summary provided.'}</p>
                </div>
                <Select
                  className="w-40"
                  value={inc.status}
                  onChange={(e) => updateStatus.mutate({ id: inc._id, status: e.target.value })}
                >
                  <option value="investigating">Investigating</option>
                  <option value="identified">Identified</option>
                  <option value="monitoring">Monitoring</option>
                  <option value="resolved">Resolved</option>
                </Select>
              </div>

              <div className="space-y-1.5 border-l border-border-subtle pl-3">
                {(inc.timeline || []).map((t, idx) => (
                  <div key={idx} className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">{t.message}</span>
                    <span className="font-mono text-[10px] text-slate-500">
                      {formatRelativeTime(t.createdAt)}
                    </span>
                  </div>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const msg = noteById[inc._id];
                  if (msg?.trim()) addTimeline.mutate({ id: inc._id, message: msg });
                }}
                className="flex gap-2"
              >
                <Input
                  placeholder="Add timeline update..."
                  value={noteById[inc._id] || ''}
                  onChange={(e) => setNoteById((prev) => ({ ...prev, [inc._id]: e.target.value }))}
                />
                <Button type="submit" size="icon" variant="secondary">
                  <Send className="h-3.5 w-3.5" />
                </Button>
              </form>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Declare Incident">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <Input required placeholder="API latency spike in eu-west" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Select value={severity} onChange={(e) => setSeverity(e.target.value)}>
            <option value="sev1">SEV-1 (Critical Outage)</option>
            <option value="sev2">SEV-2 (Major Degradation)</option>
            <option value="sev3">SEV-3 (Minor Impact)</option>
            <option value="sev4">SEV-4 (Low)</option>
          </Select>
          <Textarea placeholder="Customer impact and initial symptoms..." value={summary} onChange={(e) => setSummary(e.target.value)} />
          {error && <p className="text-xs text-rose-400">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" size="sm">Declare</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
