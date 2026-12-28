import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { io } from 'socket.io-client';
import { SOCKET_EVENTS } from '@opspilot/shared';
import { useJarvisStore } from '@/features/jarvis/JarvisStore.js';
import { useAuthStore } from '@/store/useAuthStore';
import { invalidateMutationQueries } from './queryInvalidation.js';
import { api, refreshAccessToken } from '@/lib/api';

/**
 * Single Socket.IO listener syncing TanStack Query approval & engineering caches.
 * Guards against out-of-order updates by comparing `version` when present.
 */
export function useRealtimeEvents() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const orgId = useAuthStore((s) => s.orgId);
  const activeProjectId = useAuthStore((s) => s.activeProjectId);
  const setSocketStatus = useAuthStore((s) => s.setSocketStatus);
  const queryClient = useQueryClient();
  const socketRef = useRef(null);
  const replayCursorRef = useRef(null);
  const replayOrgIdRef = useRef(orgId);
  const activeProjectIdRef = useRef(activeProjectId);
  activeProjectIdRef.current = activeProjectId;

  useEffect(() => {
    if (!accessToken) {
      setSocketStatus('disconnected');
      return;
    }

    setSocketStatus('connecting');
    const socket = io({
      path: '/socket.io',
      auth: { token: accessToken },
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    const upsertApproval = (record) => {
      if (!record?._id) {
        void queryClient.invalidateQueries({ queryKey: ['approvals'] });
        void queryClient.invalidateQueries({ queryKey: ['approval'] });
        void queryClient.invalidateQueries({ queryKey: ['ai'] });
        return;
      }
      queryClient.setQueryData(['approval', record._id], (prev) => {
        if (prev?.data?.version && record.version && record.version < prev.data.version) {
          return prev;
        }
        return { data: record };
      });
      // Synchronize correlated chat toolCall status without conflating approved with executed
      if (record.status) {
        const resultPayload =
          record.status === 'executed' || record.status === 'failed'
            ? {
                decisionStatus: 'approved',
                executionStatus: record.status,
                executionResult: record.executionResult || null,
              }
            : undefined;
        useJarvisStore
          .getState()
          .syncToolCallStatusByRequestId(record._id, record.status, resultPayload);
      }
      void queryClient.invalidateQueries({ queryKey: ['approvals', orgId] });
      void queryClient.invalidateQueries({ queryKey: ['approval', record._id] });
      void queryClient.invalidateQueries({ queryKey: ['ai'] });
    };

    const seenEventIds = new Set();
    const applyOutboxEvent = (event) => {
      if (event?.eventId) {
        if (seenEventIds.has(event.eventId)) return;
        seenEventIds.add(event.eventId);
        if (seenEventIds.size > 1000) seenEventIds.delete(seenEventIds.values().next().value);
      }
      if (event?.eventType === SOCKET_EVENTS.ENTITY_MUTATED) {
        invalidateMutationQueries(queryClient, {
          category: event.category,
          toolName: event.toolName,
          operation: event.operation || 'write',
        });
      } else if ([SOCKET_EVENTS.AI_APPROVAL_UPDATED, SOCKET_EVENTS.AI_ACTION_UPDATED, SOCKET_EVENTS.AI_APPROVAL_REQUESTED].includes(event?.eventType)) {
        upsertApproval(event);
      }
    };
    const recoverOutbox = async () => {
      if (typeof window === 'undefined') return;
      if (replayOrgIdRef.current !== orgId) {
        replayOrgIdRef.current = orgId;
        replayCursorRef.current = null;
      }
      const storageKey = `opspilot:outbox-cursor:${orgId}`;
      try {
        replayCursorRef.current ||= window.sessionStorage.getItem(storageKey);
      } catch {
        // Recovery still works within this mounted session when storage is unavailable.
      }
      for (let page = 0; page < 10; page += 1) {
        const cursor = replayCursorRef.current;
        const query = new URLSearchParams({ limit: '100' });
        if (cursor) query.set('cursor', cursor);
        try {
          const response = await api.get(`/api/v1/realtime/events?${query.toString()}`);
          const events = response?.data?.events || [];
          for (const event of events) applyOutboxEvent(event);
          const nextCursor = response?.data?.cursor || cursor;
          replayCursorRef.current = nextCursor;
          try { if (nextCursor) window.sessionStorage.setItem(storageKey, nextCursor); } catch { /* storage is optional */ }
          if (events.length < 100 || !nextCursor || nextCursor === cursor) break;
        } catch {
          break;
        }
      }
    };

    socket.on('connect', () => {
      setSocketStatus('connected');
      if (activeProjectIdRef.current) {
        socket.emit(SOCKET_EVENTS.JOIN_ROOM, { scope: 'project', id: activeProjectIdRef.current });
      }
      // Recover authoritative state after reconnect (including inline JARVIS approval cards)
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
      void queryClient.invalidateQueries({ queryKey: ['approval'] });
      void recoverOutbox();
    });

    socket.on('disconnect', () => setSocketStatus('disconnected'));
    socket.on('connect_error', (error) => {
      setSocketStatus('disconnected');
      if (/unauthorized/i.test(String(error?.message || ''))) {
        void refreshAccessToken();
      }
    });

    const invalidateItems = () => void queryClient.invalidateQueries({ queryKey: ['work-items'] });
    const invalidateSprints = () => void queryClient.invalidateQueries({ queryKey: ['sprints'] });
    const invalidateComments = () => void queryClient.invalidateQueries({ queryKey: ['comments'] });
    const invalidateGithub = () => void queryClient.invalidateQueries({ queryKey: ['github'] });

    socket.on(SOCKET_EVENTS.WORKITEM_CREATED, invalidateItems);
    socket.on(SOCKET_EVENTS.WORKITEM_UPDATED, invalidateItems);
    socket.on(SOCKET_EVENTS.WORKITEM_DELETED, invalidateItems);
    socket.on(SOCKET_EVENTS.SPRINT_UPDATED, invalidateSprints);
    socket.on(SOCKET_EVENTS.COMMENT_CREATED, invalidateComments);
    socket.on(SOCKET_EVENTS.GITHUB_SYNCED, invalidateGithub);
    socket.on(SOCKET_EVENTS.GITHUB_PR_UPDATED, invalidateGithub);
    socket.on(SOCKET_EVENTS.ENTITY_MUTATED, (evt) => {
      const cat = String(evt?.category || '').toLowerCase();
      applyOutboxEvent({ ...evt, eventType: SOCKET_EVENTS.ENTITY_MUTATED });
      if (evt?.projectId && ['engineering', 'sprints', 'projects'].includes(cat)) {
        useAuthStore.getState().setActiveProjectId(String(evt.projectId));
      }
    });
    socket.on(SOCKET_EVENTS.GITHUB_WEBHOOK_RECEIVED, (evt) => {
      invalidateGithub();
      toast.info(`GitHub webhook: ${evt?.event || 'event'}`);
    });

    socket.on(SOCKET_EVENTS.AI_RUN_EVENT, () => void queryClient.invalidateQueries({ queryKey: ['ai'] }));
    socket.on(SOCKET_EVENTS.AI_APPROVAL_REQUESTED, (act) => {
      upsertApproval(act);
      toast.warning(`HITL Approval Required: ${act?.title || 'AI Action'}`);
    });
    socket.on(SOCKET_EVENTS.AI_APPROVAL_UPDATED, upsertApproval);
    socket.on(SOCKET_EVENTS.AI_EXECUTION_STARTED, upsertApproval);
    socket.on(SOCKET_EVENTS.AI_EXECUTION_COMPLETED, (act) => {
      upsertApproval(act);
      toast.success(`Action executed: ${act?.title || 'AI Action'}`);
    });
    socket.on(SOCKET_EVENTS.AI_EXECUTION_FAILED, (act) => {
      upsertApproval(act);
      toast.error(`Execution failed: ${act?.title || 'AI Action'}`);
    });
    // Legacy aliases
    socket.on(SOCKET_EVENTS.AI_ACTION_REQUESTED, upsertApproval);
    socket.on(SOCKET_EVENTS.AI_ACTION_UPDATED, upsertApproval);

    return () => {
      socketRef.current = null;
      socket.disconnect();
      setSocketStatus('disconnected');
    };
  }, [accessToken, orgId, queryClient, setSocketStatus]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !socket.connected || !activeProjectId) return;
    socket.emit(SOCKET_EVENTS.JOIN_ROOM, { scope: 'project', id: activeProjectId });
  }, [activeProjectId]);
}
