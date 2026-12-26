import { MessageSquarePlus, Sparkles, Trash2, X } from 'lucide-react';
import { useJarvisContext } from './hooks/useJarvisContext.js';
import { JarvisAgentStatus } from './JarvisAgentStatus.jsx';
import { JarvisContextPill } from './JarvisContextPill.jsx';
import { useJarvisStore } from './JarvisStore.js';

export function JarvisHeader({ onClose }) {
  const streaming = useJarvisStore((s) => s.streaming);
  const statusText = useJarvisStore((s) => s.activeStatusText);
  const newConversation = useJarvisStore((s) => s.newConversation);
  const clearActiveConversation = useJarvisStore((s) => s.clearActiveConversation);
  const dismissContextKey = useJarvisStore((s) => s.dismissContextKey);
  const conversations = useJarvisStore((s) => s.conversations);
  const activeConversationId = useJarvisStore((s) => s.activeConversationId);
  const selectConversation = useJarvisStore((s) => s.selectConversation);

  const { pills } = useJarvisContext();

  return (
    <div className="border-b border-line-subtle bg-surface/60 px-4 py-3 space-y-2.5 backdrop-blur-md">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-gradient-to-br from-accent-cyan/20 to-accent-indigo/25 text-core-ice shadow-specular">
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-xs font-semibold tracking-tight text-ink-primary">
              JARVIS Command Center
            </h2>
            <JarvisAgentStatus streaming={streaming} statusText={statusText} />
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={newConversation}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            title="New conversation"
          >
            <MessageSquarePlus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={clearActiveConversation}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-rose-300"
            title="Clear current conversation"
          >
            <Trash2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            title="Close JARVIS (Cmd/Ctrl+J)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Multi-conversation switcher */}
      {conversations.length > 1 && (
        <div className="flex gap-1 overflow-x-auto pb-0.5">
          {conversations.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => selectConversation(c.id)}
              className={`whitespace-nowrap rounded-md px-2 py-0.5 font-mono text-[10px] border transition-colors ${
                c.id === activeConversationId
                  ? 'border-accent-cyan/40 bg-accent-cyan/10 text-accent-cyan'
                  : 'border-border-subtle text-slate-400 hover:text-white'
              }`}
            >
              {c.title}
            </button>
          ))}
        </div>
      )}

      {/* Dismissible context pills */}
      {pills.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {pills.map((p) => (
            <JarvisContextPill
              key={p.key}
              label={p.label}
              onDismiss={() => dismissContextKey(p.key)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
