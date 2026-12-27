import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Mic, MicOff, PhoneOff, RefreshCw, Square } from 'lucide-react';
import { api } from '@/lib/api';
import { Badge, Button } from '@/components/ui/primitives';
import { useAuthStore } from '@/store/useAuthStore';
import { useJarvisStore } from '../JarvisStore.js';
import { useJarvisNavigator } from '../navigation/useJarvisNavigator.js';
import { useJarvisVoice } from './useJarvisVoice.js';
import { createVoiceTranscriptManager } from './voiceTranscriptManager.js';

const STATUS_STYLE = {
  idle: 'text-slate-400',
  connecting: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  reconnecting: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  listening: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  processing: 'border-indigo-500/40 bg-indigo-500/10 text-indigo-300',
  speaking: 'border-accent-cyan/40 bg-accent-cyan/10 text-accent-cyan',
  interrupted: 'border-orange-500/40 bg-orange-500/10 text-orange-300',
  disconnected: 'border-slate-600/50 bg-slate-700/30 text-slate-300',
  error: 'border-rose-500/40 bg-rose-500/10 text-rose-300',
};

const TOOL_QUERY_INVALIDATIONS = {
  'project.create': [['projects'], ['workspaces'], ['audit-logs']],
  'workspace.create': [['workspaces'], ['projects'], ['audit-logs']],
  'sprint.create': [['sprints'], ['projects'], ['work-items'], ['predictions']],
  'sprint.update': [['sprints'], ['projects'], ['work-items'], ['predictions']],
  'workitem.create_direct': [['work-items'], ['projects'], ['sprints'], ['ops', 'analytics'], ['predictions']],
  'workitem.update': [['work-items'], ['projects'], ['sprints'], ['ops', 'analytics'], ['predictions']],
  'workitem.update_status': [['work-items'], ['projects'], ['sprints'], ['ops', 'analytics'], ['predictions']],
  'incident.create': [['ops', 'incidents'], ['incidents'], ['ops', 'analytics']],
  'incident.update': [['ops', 'incidents'], ['incidents'], ['ops', 'analytics']],
  'release.create': [['ops', 'releases'], ['ops', 'analytics']],
  'release.update': [['ops', 'releases'], ['ops', 'analytics']],
  'security.create_finding': [['ops', 'security']],
  'security.update_finding': [['ops', 'security']],
  'service.create': [['sre', 'services'], ['sre', 'alerts'], ['sre', 'metrics-summary']],
  'service.update': [['sre', 'services'], ['sre', 'alerts'], ['sre', 'metrics-summary']],
  'team.create': [['members']],
  'github.sync_now': [['github']],
  'github.list_repositories': [['github']],
  'agents.dispatch_run': [['ai', 'runs'], ['ai', 'actions']],
  'coder.launch_session': [['coder', 'sessions'], ['approvals'], ['ai']],
  'coder_launch_session': [['coder', 'sessions'], ['approvals'], ['ai']],
  'workflow_run': [['workflows'], ['ai']],
  'propose_action': [['approvals'], ['ai']],
};

const DEFAULT_MUTATION_KEYS = [
  ['projects'],
  ['workspaces'],
  ['work-items'],
  ['sprints'],
  ['ops', 'incidents'],
  ['incidents'],
  ['ops', 'releases'],
  ['ops', 'security'],
  ['ops', 'analytics'],
  ['sre', 'services'],
  ['sre', 'traces'],
  ['members'],
  ['github'],
  ['approvals'],
  ['ai'],
  ['audit-logs'],
];

function invalidateQueriesForVoiceTool(queryClient, toolName, args) {
  const rawName = String(args?.toolName || toolName || '');
  const normalized = rawName.includes('.') ? rawName : rawName.replace(/_/g, '.');
  const keys =
    TOOL_QUERY_INVALIDATIONS[rawName] ||
    TOOL_QUERY_INVALIDATIONS[normalized] ||
    (toolName === 'opspilot_execute_action' || toolName === 'propose_action'
      ? DEFAULT_MUTATION_KEYS
      : null);
  if (!keys) return;
  for (const queryKey of keys) {
    queryClient.invalidateQueries({ queryKey });
  }
}

export function JarvisVoicePanel({ onTranscript }) {
  const queryClient = useQueryClient();
  const activeConvId = useJarvisStore((s) => s.activeConversationId);
  const appendMessage = useJarvisStore((s) => s.appendMessage);
  const updateMessage = useJarvisStore((s) => s.updateMessage);
  const setVoiceStatus = useJarvisStore((s) => s.setVoiceStatus);
  const { executeNavigation } = useJarvisNavigator();

  const activeConvIdRef = useRef(activeConvId);
  const modelRef = useRef(null);
  activeConvIdRef.current = activeConvId;

  const transcriptManager = useMemo(
    () =>
      createVoiceTranscriptManager({
        getConvId: () => activeConvIdRef.current,
        appendMessage,
        updateMessage,
        getModel: () => modelRef.current,
      }),
    [appendMessage, updateMessage]
  );

  // Reset turn tracker when switching conversations
  useEffect(() => {
    transcriptManager.reset();
  }, [activeConvId, transcriptManager]);

  const handleTranscript = useCallback(
    (evt) => {
      if (!evt?.text) return;
      if (evt.model) modelRef.current = evt.model;
      transcriptManager.handleTranscript({ role: evt.role, text: evt.text });
      if (onTranscript) onTranscript(evt.text, evt.role);
    },
    [transcriptManager, onTranscript]
  );

  const handleInterrupted = useCallback(() => {
    transcriptManager.markInterrupted();
  }, [transcriptManager]);

  const handleTurnComplete = useCallback(() => {
    transcriptManager.endTurn();
  }, [transcriptManager]);

  const handleExecuteTool = useCallback(
    async ({ name, args }) => {
      const res = await api.post('/api/v1/voice/tool-call', { toolName: name, args });
      const payload = res?.data;

      invalidateQueriesForVoiceTool(queryClient, name, args);

      if (name === 'nav_open_route' && payload?.result?.navigationIntent) {
        const navOutcome = executeNavigation(payload.result.navigationIntent);
        return {
          ok: navOutcome.ok,
          status: navOutcome.ok ? 'navigated' : 'navigation_rejected',
          evidence: payload.evidence,
          navigatedTo: navOutcome.target || null,
          reason: navOutcome.reason || null,
        };
      }

      const targetProjectId = payload?.result?.projectId;
      if (targetProjectId) {
        useAuthStore.getState().setActiveProjectId(String(targetProjectId));
      }

      const isCoderLaunch =
        name === 'coder_launch_session' ||
        (name === 'opspilot_execute_action' && args?.toolName === 'coder.launch_session');
      if (isCoderLaunch && payload?.result?.id) {
        executeNavigation({
          route: '/coder',
          query: { session: String(payload.result.id) },
        });
      }

      return {
        ok: true,
        status: payload?.status || 'succeeded',
        executionId: payload?.executionId || null,
        evidence: payload?.evidence || null,
        data: payload?.result ?? payload?.action ?? null,
      };
    },
    [executeNavigation, queryClient]
  );

  const {
    status,
    error,
    transcript,
    sessionSeconds,
    sessionInfo,
    connect,
    disconnect,
    interrupt,
  } = useJarvisVoice({
    onTranscript: handleTranscript,
    onInterrupted: handleInterrupted,
    onTurnComplete: handleTurnComplete,
    onExecuteTool: handleExecuteTool,
  });

  if (sessionInfo?.model) {
    modelRef.current = sessionInfo.model;
  }

  useEffect(() => {
    setVoiceStatus(status);
  }, [status, setVoiceStatus]);

  const isActive =
    status === 'connecting' ||
    status === 'reconnecting' ||
    status === 'listening' ||
    status === 'processing' ||
    status === 'speaking' ||
    status === 'interrupted';

  const formatTime = (s) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div className="border-b border-border-subtle bg-canvas/70 px-4 py-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge className={STATUS_STYLE[status] || STATUS_STYLE.idle}>
            Voice: {status}
          </Badge>
          {isActive && (
            <span className="font-mono text-[12px] text-slate-400">
              {formatTime(sessionSeconds)}
            </span>
          )}
          {sessionInfo?.model && (
            <span className="hidden sm:inline font-mono text-[12px] text-slate-500">
              {sessionInfo.model}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {status === 'speaking' && (
            <Button type="button" size="sm" variant="secondary" onClick={interrupt}>
              <Square className="h-3 w-3" />
              Interrupt
            </Button>
          )}
          {isActive ? (
            <Button type="button" size="sm" variant="danger" onClick={disconnect}>
              <PhoneOff className="h-3.5 w-3.5" />
              Disconnect
            </Button>
          ) : (
            <Button type="button" size="sm" variant="cyan" onClick={() => void connect()}>
              {status === 'disconnected' || status === 'error' ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reconnect
                </>
              ) : (
                <>
                  {status === 'error' ? (
                    <MicOff className="h-3.5 w-3.5" />
                  ) : (
                    <Mic className="h-3.5 w-3.5" />
                  )}
                  Live Voice
                </>
              )}
            </Button>
          )}
        </div>
      </div>

      {error && (
        <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[12px] text-rose-300">
          {error}
        </p>
      )}
      {transcript && isActive && (
        <p className="truncate text-[12px] text-slate-400 italic">{transcript}</p>
      )}
    </div>
  );
}
