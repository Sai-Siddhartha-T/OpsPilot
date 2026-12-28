import ReactMarkdown from 'react-markdown';
import { MessagePrimitive, ThreadPrimitive, useAuiState } from '@assistant-ui/react';
import { Bot, Sparkles, User } from 'lucide-react';
import { Badge } from '@/components/ui/primitives';
import { AgentStatusToolUI } from './tools/AgentStatusToolUI.jsx';
import { jarvisToolRenderers } from './tools/jarvisToolkit.js';

function UserMessage() {
  const meta = useAuiState((s) => s.message?.metadata?.custom) || {};
  return (
    <div className="flex justify-end gap-2">
      <div className="max-w-[85%] space-y-1">
        {meta.source === 'voice' && (
          <div className="flex justify-end">
            <Badge className="font-mono text-[13px] border-accent-cyan/30 bg-accent-cyan/10 text-accent-cyan">
              Voice
            </Badge>
          </div>
        )}
        <div className="rounded-2xl rounded-tr-sm border border-accent-indigo/30 bg-accent-indigo/15 px-3.5 py-2.5 text-xs text-slate-100 whitespace-pre-wrap">
          <MessagePrimitive.Parts />
        </div>
      </div>
      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-slate-300">
        <User className="h-3.5 w-3.5" />
      </div>
    </div>
  );
}

function MarkdownText({ text }) {
  if (!text) return null;
  return (
    <div className="rounded-xl border border-border-subtle bg-surface/90 p-3.5 text-xs leading-relaxed text-slate-100 prose prose-invert prose-xs max-w-none">
      <ReactMarkdown>{text}</ReactMarkdown>
    </div>
  );
}

function AssistantMessage() {
  const meta = useAuiState((s) => s.message?.metadata?.custom) || {};

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-accent-cyan/30 bg-accent-cyan/15 text-accent-cyan">
          <Bot className="h-3.5 w-3.5" />
        </div>
        <span className="text-[13px] font-semibold text-slate-200">
          {meta.agentTitle || 'JARVIS'}
        </span>
        {meta.source === 'voice' && (
          <Badge className="font-mono text-[13px] border-accent-cyan/30 bg-accent-cyan/10 text-accent-cyan">
            Voice
          </Badge>
        )}
        {meta.interrupted && (
          <Badge className="font-mono text-[13px] border-amber-500/30 bg-amber-500/10 text-amber-300">
            Interrupted
          </Badge>
        )}
        {meta.provider && (
          <Badge className="font-mono text-[13px]">
            {meta.provider}/{meta.model}
          </Badge>
        )}
      </div>

      <AgentStatusToolUI events={meta.events} evidence={meta.evidence} replanningCount={meta.replanningCount} />

      {meta.error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {meta.error}
        </div>
      )}

      <MessagePrimitive.Parts
        components={{
          Text: MarkdownText,
          tools: {
            by_name: jarvisToolRenderers,
          },
        }}
      />
    </div>
  );
}

export function JarvisThread() {
  return (
    <ThreadPrimitive.Root className="flex min-h-0 flex-1 flex-col">
      <ThreadPrimitive.Viewport className="flex-1 overflow-y-auto p-4 space-y-4">
        <ThreadPrimitive.Empty>
          <div className="flex flex-1 flex-col items-center justify-center py-12 px-6 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-accent-cyan/25 bg-accent-cyan/10 text-accent-cyan">
              <Sparkles className="h-6 w-6" />
            </div>
            <p className="text-sm font-medium text-slate-100">
              Ask JARVIS anything about your engineering ops.
            </p>
            <p className="mt-1.5 max-w-xs text-xs text-slate-400">
              Try slash commands like <code className="font-mono text-accent-cyan">/review</code>,{' '}
              <code className="font-mono text-accent-cyan">/investigate-incident</code>, or{' '}
              <code className="font-mono text-accent-cyan">/create-task</code>.
            </p>
          </div>
        </ThreadPrimitive.Empty>

        <ThreadPrimitive.Messages
          components={{
            UserMessage,
            AssistantMessage,
          }}
        />
      </ThreadPrimitive.Viewport>
    </ThreadPrimitive.Root>
  );
}
