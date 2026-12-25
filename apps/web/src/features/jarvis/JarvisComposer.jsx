import { useState } from 'react';
import { Send, Square } from 'lucide-react';
import { VoiceCommandButton } from '@/components/layout/VoiceCommandButton.jsx';
import { Button, Select, Textarea } from '@/components/ui/primitives';
import { useJarvisStream } from './hooks/useJarvisStream.js';
import { useJarvisStore } from './JarvisStore.js';

const AGENT_OPTIONS = [
  { id: '', label: 'Auto (Supervisor)' },
  { id: 'engineering_manager', label: 'Eng Manager' },
  { id: 'developer', label: 'Developer' },
  { id: 'code_review', label: 'Code Review' },
  { id: 'qa', label: 'QA' },
  { id: 'devops', label: 'DevOps' },
  { id: 'sre', label: 'SRE' },
  { id: 'security', label: 'Security' },
  { id: 'documentation', label: 'Documentation' },
];

const SLASH_COMMANDS = [
  { cmd: '/summarize', expansion: 'Summarize the current module status and blockers.' },
  { cmd: '/review', expansion: 'Review recent code changes for bugs, security risks, and edge cases.' },
  { cmd: '/debug', expansion: 'Diagnose the root cause and propose a minimal fix.' },
  { cmd: '/create-task', expansion: 'Create task to ' },
  { cmd: '/investigate-incident', expansion: 'Investigate the active incident and correlate recent deployments.' },
  { cmd: '/run-tests', expansion: 'Outline tests to run and analyze any failures.' },
];

export function JarvisComposer() {
  const [prompt, setPrompt] = useState('');
  const selectedAgent = useJarvisStore((s) => s.selectedAgent);
  const setSelectedAgent = useJarvisStore((s) => s.setSelectedAgent);
  const llmProvider = useJarvisStore((s) => s.llmProvider);
  const setLlmProvider = useJarvisStore((s) => s.setLlmProvider);
  const streaming = useJarvisStore((s) => s.streaming);

  const { send, stop } = useJarvisStream();
  const showSlash = prompt.startsWith('/') && !prompt.includes(' ');
  const matchingSlash = showSlash
    ? SLASH_COMMANDS.filter((c) => c.cmd.startsWith(prompt.toLowerCase()))
    : [];

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!prompt.trim() || streaming) return;
    void send(prompt);
    setPrompt('');
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="relative border-t border-border-subtle bg-surface/90 p-3.5 space-y-2.5"
    >
      {matchingSlash.length > 0 && (
        <div className="absolute bottom-full left-3 right-3 mb-2 rounded-xl border border-border-strong bg-surface-elevated p-1.5 shadow-xl">
          {matchingSlash.map((item) => (
            <button
              key={item.cmd}
              type="button"
              onClick={() => setPrompt(item.expansion)}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-white/10"
            >
              <span className="font-mono text-accent-cyan">{item.cmd}</span>
              <span className="truncate ml-3 text-[11px] text-slate-400">{item.expansion}</span>
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Select
          value={selectedAgent}
          onChange={(e) => setSelectedAgent(e.target.value)}
          className="h-8 text-xs"
        >
          {AGENT_OPTIONS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </Select>
        <Select
          value={llmProvider}
          onChange={(e) => setLlmProvider(e.target.value)}
          className="h-8 text-xs"
        >
          <option value="gemini">Gemini (3.5-flash-lite)</option>
          <option value="openai">OpenAI</option>
          <option value="anthropic">Anthropic</option>
          <option value="ollama">Ollama (Local)</option>
        </Select>
      </div>

      <Textarea
        className="min-h-[68px] text-xs"
        placeholder="Ask JARVIS or type / for commands... (Cmd/Ctrl+J toggles drawer)"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSubmit(e);
          }
        }}
      />

      <div className="flex items-center gap-2">
        {streaming ? (
          <Button type="button" variant="danger" className="flex-1" size="sm" onClick={stop}>
            <Square className="h-3.5 w-3.5" />
            Stop Generation
          </Button>
        ) : (
          <Button type="submit" variant="cyan" className="flex-1" size="sm" disabled={!prompt.trim()}>
            <Send className="h-3.5 w-3.5" />
            Send to JARVIS
          </Button>
        )}
        <VoiceCommandButton
          onTranscript={(text) => setPrompt((p) => (p ? `${p} ${text}` : text))}
        />
      </div>
    </form>
  );
}
