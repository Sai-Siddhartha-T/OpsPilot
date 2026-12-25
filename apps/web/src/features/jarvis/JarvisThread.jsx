import ReactMarkdown from 'react-markdown';
import { Bot, Sparkles, User } from 'lucide-react';
import { Badge } from '@/components/ui/primitives';
import { useJarvisStore } from './JarvisStore.js';
import { AgentStatusToolUI } from './tools/AgentStatusToolUI.jsx';
import { ApprovalToolUI } from './tools/ApprovalToolUI.jsx';

export function JarvisThread() {
  const conversations = useJarvisStore((s) => s.conversations);
  const activeId = useJarvisStore((s) => s.activeConversationId);
  const activeConv = conversations.find((c) => c.id === activeId);
  const messages = activeConv?.messages ?? [];

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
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
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-4">
      {messages.map((msg) => {
        if (msg.role === 'user') {
          return (
            <div key={msg.id} className="flex justify-end gap-2">
              <div className="max-w-[85%] rounded-2xl rounded-tr-sm border border-accent-indigo/30 bg-accent-indigo/15 px-3.5 py-2.5 text-xs text-slate-100 whitespace-pre-wrap">
                {msg.content}
              </div>
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-slate-300">
                <User className="h-3.5 w-3.5" />
              </div>
            </div>
          );
        }

        return (
          <div key={msg.id} className="space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-accent-cyan/30 bg-accent-cyan/15 text-accent-cyan">
                <Bot className="h-3.5 w-3.5" />
              </div>
              <span className="text-[11px] font-semibold text-slate-200">
                {msg.agentTitle || 'JARVIS'}
              </span>
              {msg.provider && (
                <Badge className="font-mono text-[9px]">
                  {msg.provider}/{msg.model}
                </Badge>
              )}
            </div>

            <AgentStatusToolUI events={msg.events} />

            {msg.error && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {msg.error}
              </div>
            )}

            {msg.content && (
              <div className="rounded-xl border border-border-subtle bg-surface/90 p-3.5 text-xs leading-relaxed text-slate-100 prose prose-invert prose-xs max-w-none">
                <ReactMarkdown>{msg.content}</ReactMarkdown>
              </div>
            )}

            {(msg.approvals || []).map((act) => (
              <ApprovalToolUI key={act._id} action={act} />
            ))}
          </div>
        );
      })}
    </div>
  );
}
