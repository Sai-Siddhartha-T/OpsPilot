import { useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/store/useAuthStore';
import { useJarvisStore } from '../JarvisStore.js';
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
