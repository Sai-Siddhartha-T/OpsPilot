import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  CircleDashed,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, Input, Modal, Select, Textarea } from '@/components/ui/primitives';

export function BrainPage() {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState('');
  const [llmProvider, setLlmProvider] = useState('gemini');
  const [searchResult, setSearchResult] = useState(null);
  const [searchError, setSearchError] = useState(null);

  const [ingestOpen, setIngestOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [sourceType, setSourceType] = useState('doc');
  const [content, setContent] = useState('');
  const [ingestError, setIngestError] = useState(null);

  const { data: statusRes } = useQuery({
    queryKey: ['brain', 'status'],
    queryFn: () => api.get('/api/v1/brain/status'),
    refetchInterval: 20000,
  });

  const { data: docsRes } = useQuery({
    queryKey: ['brain', 'docs'],
    queryFn: () => api.get('/api/v1/brain/documents'),
  });

  const aiStatus = statusRes?.data;
  const docs = docsRes?.data ?? [];

  const searchMutation = useMutation({
    mutationFn: () =>
      api.post('/api/v1/brain/search', {
        query,
        synthesize: true,
        llmProvider,
      }),
    onSuccess: (res) => {
      setSearchError(null);
      setSearchResult(res.data);
    },
    onError: (err) => {
      setSearchResult(null);
      setSearchError(err instanceof ApiError ? err.message : 'Search failed');
    },
  });

  const ingestMutation = useMutation({
    mutationFn: () =>
      api.post('/api/v1/brain/ingest', {
        title,
        sourceType,
        content,
      }),
    onSuccess: () => {
      setIngestError(null);
      setIngestOpen(false);
      setTitle('');
      setContent('');
      void queryClient.invalidateQueries({ queryKey: ['brain', 'docs'] });
    },
    onError: (err) => {
      setIngestError(err instanceof ApiError ? err.message : 'Ingestion failed');
    },
  });

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Company Brain</h1>
          <p className="mt-1 text-sm text-slate-400">
            Tenant-isolated RAG powered by FastAPI, multi-provider LLMs, and MongoDB Atlas Vector Search.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Badge
            className={
              aiStatus?.aiServiceUp
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
            }
          >
            {aiStatus?.aiServiceUp ? (
              <CheckCircle2 className="h-3 w-3" />
            ) : (
              <CircleDashed className="h-3 w-3" />
            )}
            AI Service: {aiStatus?.aiServiceUp ? 'Online' : 'Offline'}
          </Badge>
          <Button size="sm" onClick={() => setIngestOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Ingest Knowledge
          </Button>
        </div>
      </div>

      {/* Semantic Search Bar */}
      <Card className="border-accent-cyan/20">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (query.trim()) searchMutation.mutate();
          }}
          className="flex flex-col gap-3 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <Input
              className="pl-9"
              placeholder="Ask Company Brain (e.g., How do we verify GitHub webhooks?)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <Select
            className="sm:w-36"
            value={llmProvider}
            onChange={(e) => setLlmProvider(e.target.value)}
          >
            <option value="gemini">Gemini</option>
            <option value="openai">OpenAI</option>
            <option value="anthropic">Anthropic</option>
            <option value="ollama">Ollama (Local)</option>
          </Select>
          <Button type="submit" variant="cyan" disabled={searchMutation.isPending}>
            <Sparkles className="h-3.5 w-3.5" />
            {searchMutation.isPending ? 'Searching...' : 'Ask Brain'}
          </Button>
        </form>

        {searchError && (
          <div className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {searchError}
          </div>
        )}

        {searchResult && (
          <div className="mt-5 space-y-4 border-t border-border-subtle pt-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] text-slate-400">
                retrieval mode: <span className="text-accent-cyan">{searchResult.mode}</span>
              </span>
              {searchResult.provider && (
                <Badge className="font-mono text-[10px]">
                  {searchResult.provider} / {searchResult.model}
                </Badge>
              )}
            </div>

            {searchResult.answer && (
              <div className="rounded-xl border border-accent-cyan/25 bg-accent-cyan/5 p-4 text-sm leading-relaxed text-slate-100 whitespace-pre-wrap">
                {searchResult.answer}
              </div>
            )}

            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Grounded Citations ({searchResult.citations?.length ?? 0})
              </p>
              {(searchResult.citations ?? []).map((c, idx) => (
                <div
                  key={`${c.docId}-${c.chunkIndex}`}
                  className="rounded-lg border border-border-subtle bg-canvas/70 p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-200">
                      [{idx + 1}] {c.title}
                    </span>
                    <Badge className="font-mono text-[10px]">{c.sourceType}</Badge>
                  </div>
                  <p className="mt-1.5 line-clamp-3 text-slate-400">{c.content}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* Ingested Documents */}
      <div className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
          <BookOpen className="h-4 w-4 text-accent-indigo" />
          Indexed Knowledge Documents ({docs.length})
        </h2>
        {docs.length === 0 ? (
          <EmptyState
            icon={<BrainCircuit className="h-5 w-5" />}
            title="Company Brain is empty"
            description="Ingest architecture docs, RFCs, runbooks, or postmortems so OpsPilot agents can cite your organization's real knowledge."
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {docs.map((doc) => (
              <Card key={doc._id} className="space-y-2">
                <div className="flex items-center justify-between">
                  <Badge className="font-mono text-[10px]">{doc.sourceType}</Badge>
                  <span className="font-mono text-[10px] text-slate-500">
                    {formatRelativeTime(doc.createdAt)}
                  </span>
                </div>
                <p className="text-sm font-semibold text-white">{doc.title}</p>
                <p className="font-mono text-[10px] text-slate-500">
                  {doc.chunksCount} chunks • {doc.embeddingProvider ?? 'unknown'}
                </p>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Ingest Modal */}
      <Modal open={ingestOpen} onClose={() => setIngestOpen(false)} title="Ingest Knowledge Document">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ingestMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="mb-1 block text-xs text-slate-300">Title</label>
              <Input
                required
                placeholder="GitHub Webhook Runbook"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Type</label>
              <Select value={sourceType} onChange={(e) => setSourceType(e.target.value)}>
                <option value="doc">Doc</option>
                <option value="rfc">RFC</option>
                <option value="runbook">Runbook</option>
                <option value="postmortem">Postmortem</option>
              </Select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-300">Content</label>
            <Textarea
              required
              className="min-h-[160px]"
              placeholder="Paste markdown or plain text knowledge to chunk and embed..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
          </div>
          {ingestError && <p className="text-xs text-rose-400">{ingestError}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setIngestOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={ingestMutation.isPending}>
              {ingestMutation.isPending ? 'Embedding...' : 'Ingest'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
