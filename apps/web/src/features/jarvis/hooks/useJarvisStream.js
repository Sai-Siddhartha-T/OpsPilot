import { useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';
import { useJarvisStore } from '../JarvisStore.js';
import { matchNavigationCommand } from '../navigation/navigationRegistry.js';
import { useJarvisNavigator } from '../navigation/useJarvisNavigator.js';
import { createSseParser } from '../runtime/sseParser.js';

/**
 * Streams normalized version-1 SSE events from POST /api/v1/ai/stream.
 * - Rejects late events from cancelled/superseded runs via `activeRunId`.
 * - Seeds TanStack Query on `approval.required` and stores only a lightweight
 *   `requestId` toolCall reference in Zustand.
 */
export function useJarvisStream() {
  const abortRef = useRef(null);
  const queryClient = useQueryClient();
  const accessToken = useAuthStore((s) => s.accessToken);
  const orgId = useAuthStore((s) => s.orgId);
  const activeProjectId = useAuthStore((s) => s.activeProjectId);

  const selectedAgent = useJarvisStore((s) => s.selectedAgent);
  const llmProvider = useJarvisStore((s) => s.llmProvider);
  const activeConversationId = useJarvisStore((s) => s.activeConversationId);
  const conversations = useJarvisStore((s) => s.conversations);
  const setStreaming = useJarvisStore((s) => s.setStreaming);
  const appendMessage = useJarvisStore((s) => s.appendMessage);
  const updateMessage = useJarvisStore((s) => s.updateMessage);
  const { executeNavigation } = useJarvisNavigator();

  const stop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false, null, null);
  };

  const send = async (promptText) => {
    const trimmed = String(promptText || '').trim();
    if (!trimmed) return;

    const convId = activeConversationId;
    const conv = conversations.find((c) => c.id === convId);
    const threadId = conv?.threadId || `thread_${Date.now()}`;
    const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now() + 1}`;

    // Cancel any previous in-flight stream before starting a new run
    abortRef.current?.abort();

    appendMessage(convId, {
      id: userMsgId,
      threadId,
      runId,
      role: 'user',
      content: trimmed,
      toolCalls: [],
      createdAt: new Date().toISOString(),
    });
    appendMessage(convId, {
      id: assistantMsgId,
      threadId,
      runId,
      role: 'assistant',
      content: '',
      toolCalls: [],
      events: [],
      agentTitle: null,
      provider: null,
      model: null,
      error: null,
      createdAt: new Date().toISOString(),
    });

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true, 'Routing request...', runId);

    // Autonomous OpsPilot command router (shared governed backend tools + React Router bridge)
    const lower = trimmed.toLowerCase();
    const navMatch = matchNavigationCommand(trimmed);
    const wantsRepos = /\b(list|show|get|what are)\b.*\brepos(itor(y|ies))?\b/.test(lower);
    const wantsRisks = /\b(risk|risks)\b/.test(lower) || (/\b(analyze|assess)\b/.test(lower) && /\b(project|bug|sprint|incident)\b/.test(lower));
    const wantsOverview = /\b(command center|overview|summary)\b/.test(lower) && /\b(show|give|get|what)\b/.test(lower);

    if (navMatch || wantsRepos || wantsRisks || wantsOverview) {
      try {
        if (wantsRisks) {
          setStreaming(true, 'Analyzing live projects, bugs, sprints, and incidents...', runId);
          const res = await api.post('/api/v1/jarvis/workflows/run', {
            workflow: 'ops.analyze_risks',
            args: {},
            source: 'text',
            threadId,
          });
          const wf = res.data;
          const counts = wf.counts || {};
          const riskLines =
            (wf.topRisks || []).length === 0
              ? ['- No active incidents, unresolved bugs, or sprint risks found in current organization records.']
              : wf.topRisks.map(
                  (r) =>
                    `${r.rank}. **[${String(r.severity).toUpperCase()}]** ${r.title}${r.recordRefs?.length ? ` (refs: ${r.recordRefs.map((x) => `\`${x}\``).join(', ')})` : ''}`
                );
          const evLine = (wf.evidence || []).map((e) => `\`${e.toolName}:${e.executionId?.slice(-6)}\``).join(', ');
          updateMessage(convId, assistantMsgId, (m) => ({
            ...m,
            agentTitle: 'Operations Risk Analyst',
            provider: 'opspilot',
            model: 'workflow-engine',
            content:
              `**Live Operational Risk Analysis** (\`${wf.status}\`)\n\n` +
              `- Active projects: **${counts.activeProjects ?? 0}**\n` +
              `- Unresolved bugs: **${counts.unresolvedBugs ?? 0}** (high/critical: **${counts.highOrCriticalBugs ?? 0}**)\n` +
              `- Active sprints: **${counts.activeSprints ?? 0}**\n` +
              `- Open incidents: **${counts.openIncidents ?? 0}**\n\n` +
              `**Top Evidence-Backed Risks**\n${riskLines.join('\n')}\n\n` +
              `_Evidence: ${evLine || 'none'}_`,
          }));
          return;
        }

        if (wantsRepos) {
          setStreaming(true, 'Querying connected GitHub repositories...', runId);
          const res = await api.post('/api/v1/jarvis/tools/execute', {
            toolName: 'github.list_repositories',
            args: {},
            source: 'text',
            threadId,
          });
          const repos = res.data?.data?.repositories || [];
          const execId = res.data?.executionId || 'n/a';
          const lines =
            repos.length === 0
              ? ['No GitHub repositories are currently connected to this organization.']
              : repos.map(
                  (r) =>
                    `- **${r.fullName}** (${r.defaultBranch || 'unknown'}) — sync: \`${r.syncState}\`, last synced: \`${r.lastSyncedAt || 'unknown'}\``
                );
          updateMessage(convId, assistantMsgId, (m) => ({
            ...m,
            agentTitle: 'GitHub Intelligence',
            provider: 'opspilot',
            model: 'tool-dispatcher',
            content: `**Connected GitHub Repositories (${repos.length})**\n\n${lines.join('\n')}\n\n_Evidence: \`github.list_repositories\` • execution \`${execId}\` • provenance \`mongodb\`_`,
          }));
          return;
        }

        if (navMatch) {
          setStreaming(true, `Navigating to ${navMatch.label}...`, runId);
          const res = await api.post('/api/v1/jarvis/tools/execute', {
            toolName: 'nav.open_route',
            args: { route: navMatch.route },
            source: 'text',
            threadId,
          });
          const outcome = executeNavigation(res.data?.data?.navigationIntent);
          const execId = res.data?.executionId || 'n/a';
          updateMessage(convId, assistantMsgId, (m) => ({
            ...m,
            agentTitle: 'JARVIS Navigator',
            provider: 'opspilot',
            model: 'tool-dispatcher',
            content: outcome.ok
              ? `Opened **${outcome.label}** (\`${outcome.target}\`).\n\n_Evidence: \`nav.open_route\` • execution \`${execId}\` • provenance \`router-intent\`_`
              : `Navigation rejected: ${outcome.reason}`,
          }));
          return;
        }

        if (wantsOverview) {
          setStreaming(true, 'Querying Command Center overview...', runId);
          const res = await api.post('/api/v1/jarvis/tools/execute', {
            toolName: 'command.get_overview',
            args: {},
            source: 'text',
            threadId,
          });
          const d = res.data?.data || {};
          const execId = res.data?.executionId || 'n/a';
          updateMessage(convId, assistantMsgId, (m) => ({
            ...m,
            agentTitle: 'Command Center',
            provider: 'opspilot',
            model: 'tool-dispatcher',
            content:
              `**Organization Overview**\n\n` +
              `- Projects: **${d.projects ?? 0}**\n- Open work items: **${d.openItems ?? 0}** (bugs: **${d.unresolvedBugs ?? 0}**)\n` +
              `- Repositories: **${d.repos ?? 0}** (open PRs: **${d.openPrs ?? 0}**)\n` +
              `- Open incidents: **${d.openIncidents ?? 0}**\n- Pending approvals: **${d.pendingApprovals ?? 0}**\n\n` +
              `_Evidence: \`command.get_overview\` • execution \`${execId}\` • provenance \`mongodb\`_`,
          }));
          return;
        }
      } catch (err) {
        updateMessage(convId, assistantMsgId, (m) => ({
          ...m,
          error: err?.message || 'Autonomous tool execution failed',
        }));
        return;
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setStreaming(false, null, null);
        }
      }
    }

    const isStale = (envelope) => {
      const currentActiveRun = useJarvisStore.getState().activeRunId;
      if (currentActiveRun !== runId) return true;
      if (envelope?.runId && envelope.runId !== runId) return true;
      return false;
    };

    const parser = createSseParser(({ event, data: envelope }) => {
      if (isStale(envelope)) return;
      const type = envelope?.type || event;
      const payload = envelope?.data || {};

      if (type === 'agent.status') {
        setStreaming(true, payload.message || `${payload.agentTitle || payload.node || 'Agent'} working...`, runId);
        if (payload.events || payload.agentTitle || payload.selectedAgent) {
          updateMessage(convId, assistantMsgId, (m) => ({
            ...m,
            events: payload.events || m.events,
            agentTitle: payload.agentTitle || payload.selectedAgent || m.agentTitle,
          }));
        }
      } else if (type === 'message.delta') {
        updateMessage(convId, assistantMsgId, (m) => ({
          ...m,
          content: (m.content || '') + (payload.delta || ''),
        }));
      } else if (type === 'approval.required') {
        const reqId = payload.requestId || payload.action?._id;
        if (payload.action && reqId) {
          queryClient.setQueryData(['approval', reqId], { data: payload.action });
        }
        void queryClient.invalidateQueries({ queryKey: ['approvals', orgId] });
        void queryClient.invalidateQueries({ queryKey: ['ai'] });

        if (reqId) {
          updateMessage(convId, assistantMsgId, (m) => {
            const exists = (m.toolCalls || []).some((tc) => tc.args?.requestId === reqId);
            if (exists) return m;
            return {
              ...m,
              toolCalls: [
                ...(m.toolCalls || []),
                {
                  toolCallId: payload.toolCallId || `tc_${reqId}`,
                  toolName: 'request_human_approval',
                  args: {
                    requestId: reqId,
                    actionType: payload.actionType || payload.action?.actionType,
                    summary: payload.summary || payload.action?.title,
                    riskLevel: payload.riskLevel || payload.action?.riskLevel,
                    targetResource: payload.targetResource || payload.action?.targetResource,
                    payloadVersion: payload.payloadVersion ?? payload.action?.payloadVersion ?? 1,
                  },
                  result: null,
                  status: 'awaiting_approval',
                },
              ],
            };
          });
        }
      } else if (type === 'run.interrupted') {
        setStreaming(true, 'Paused awaiting human approval...', runId);
      } else if (type === 'run.completed') {
        updateMessage(convId, assistantMsgId, (m) => ({
          ...m,
          provider: payload.provider || null,
          model: payload.model || null,
          agentTitle: payload.agentTitle || m.agentTitle,
          events: payload.events || m.events,
        }));
        void queryClient.invalidateQueries({ queryKey: ['ai'] });
      } else if (type === 'run.failed') {
        updateMessage(convId, assistantMsgId, (m) => ({
          ...m,
          error: payload.message || 'AI execution failed',
        }));
      }
    });

    try {
      const res = await fetch('/api/v1/ai/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          ...(orgId ? { 'x-org-id': orgId } : {}),
        },
        body: JSON.stringify({
          threadId,
          runId,
          messageId: assistantMsgId,
          prompt: trimmed,
          requestedAgent: selectedAgent || null,
          llmProvider,
          projectId: activeProjectId || null,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        throw new Error(`Streaming request failed (HTTP ${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        parser.feed(decoder.decode(value, { stream: true }));
      }
      parser.flush();
    } catch (err) {
      if (err.name === 'AbortError') {
        updateMessage(convId, assistantMsgId, (m) => ({
          ...m,
          content: m.content || '_Generation stopped._',
        }));
      } else {
        updateMessage(convId, assistantMsgId, (m) => ({
          ...m,
          error: err.message || 'Unable to reach AI Service',
        }));
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setStreaming(false, null, null);
      }
    }
  };

  return { send, stop };
}
