import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { io } from 'socket.io-client';
import { SOCKET_EVENTS } from '@opspilot/shared';
import { useJarvisStore } from '@/features/jarvis/JarvisStore.js';
import { useAuthStore } from '@/store/useAuthStore';
import { invalidateMutationQueries } from './queryInvalidation.js';
import { refreshAccessToken } from '@/lib/api';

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

    socket.on('connect', () => {
      setSocketStatus('connected');
      if (activeProjectIdRef.current) {
        socket.emit(SOCKET_EVENTS.JOIN_ROOM, { scope: 'project', id: activeProjectIdRef.current });
      }
      // Recover authoritative state after reconnect (including inline JARVIS approval cards)
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
      void queryClient.invalidateQueries({ queryKey: ['approval'] });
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
      invalidateMutationQueries(queryClient, {
        category: cat,
        toolName: evt?.toolName,
        operation: 'write',
      });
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
