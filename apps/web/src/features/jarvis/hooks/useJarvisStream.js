import { useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/store/useAuthStore';
import { useJarvisStore } from '../JarvisStore.js';

/**
 * Streams SSE events from POST /api/v1/ai/stream (with clean AbortController Stop support).
 * Keeps approval records synchronized in TanStack Query rather than Zustand.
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
  const setStreaming = useJarvisStore((s) => s.setStreaming);
  const appendMessage = useJarvisStore((s) => s.appendMessage);
  const updateMessage = useJarvisStore((s) => s.updateMessage);

  const stop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false, null);
  };

  const send = async (promptText) => {
    const trimmed = String(promptText || '').trim();
    if (!trimmed) return;

    const convId = activeConversationId;
    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now() + 1}`;

    appendMessage(convId, {
      id: userMsgId,
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    });
    appendMessage(convId, {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      events: [],
      approvals: [],
      agentTitle: null,
      provider: null,
      model: null,
      error: null,
      createdAt: new Date().toISOString(),
    });

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true, 'Routing request...');

    try {
      const res = await fetch('/api/v1/ai/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          ...(orgId ? { 'x-org-id': orgId } : {}),
        },
        body: JSON.stringify({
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
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';

        for (const frame of frames) {
          const eventMatch = frame.match(/^event:\s*(.+)$/m);
          const dataMatch = frame.match(/^data:\s*(.+)$/m);
          if (!eventMatch || !dataMatch) continue;

          const eventName = eventMatch[1].trim();
          let payload = {};
          try {
            payload = JSON.parse(dataMatch[1]);
          } catch {
            continue;
          }

          if (eventName === 'status') {
            setStreaming(true, payload.message || 'Processing...');
          } else if (eventName === 'trace') {
            updateMessage(convId, assistantMsgId, (m) => ({
              ...m,
              events: payload.events || [],
              agentTitle: payload.agentTitle || payload.selectedAgent,
            }));
          } else if (eventName === 'token') {
            updateMessage(convId, assistantMsgId, (m) => ({
              ...m,
              content: (m.content || '') + (payload.delta || ''),
            }));
          } else if (eventName === 'approval') {
            if (payload?._id) {
              queryClient.setQueryData(['approval', payload._id], { data: payload });
            }
            void queryClient.invalidateQueries({ queryKey: ['approvals', orgId] });
            void queryClient.invalidateQueries({ queryKey: ['ai'] });
            updateMessage(convId, assistantMsgId, (m) => ({
              ...m,
              approvals: [...(m.approvals || []), payload],
            }));
          } else if (eventName === 'done') {
            updateMessage(convId, assistantMsgId, (m) => ({
              ...m,
              provider: payload.run?.provider || null,
              model: payload.run?.model || null,
              agentTitle: payload.run?.agentTitle || m.agentTitle,
            }));
            void queryClient.invalidateQueries({ queryKey: ['ai'] });
          } else if (eventName === 'error') {
            updateMessage(convId, assistantMsgId, (m) => ({
              ...m,
              error: payload.message || 'AI execution failed',
            }));
          }
        }
      }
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
      abortRef.current = null;
      setStreaming(false, null);
    }
  };

  return { send, stop };
}
