import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { io } from 'socket.io-client';
import { SOCKET_EVENTS } from '@opspilot/shared';
import { useJarvisStore } from '@/features/jarvis/JarvisStore.js';
import { useAuthStore } from '@/store/useAuthStore';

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

    const upsertApproval = (record) => {
      if (!record?._id) {
        void queryClient.invalidateQueries({ queryKey: ['approvals'] });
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
      void queryClient.invalidateQueries({ queryKey: ['ai'] });
    };

    socket.on('connect', () => {
      setSocketStatus('connected');
      if (activeProjectId) {
        socket.emit(SOCKET_EVENTS.JOIN_ROOM, { scope: 'project', id: activeProjectId });
      }
      // Recover authoritative state after reconnect
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
    });

    socket.on('disconnect', () => setSocketStatus('disconnected'));
    socket.on('connect_error', () => setSocketStatus('disconnected'));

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
      const map = {
        projects: [['projects'], ['workspaces'], ['audit-logs']],
        engineering: [['work-items'], ['projects'], ['sprints'], ['ops', 'analytics'], ['predictions']],
        sprints: [['sprints'], ['work-items'], ['projects'], ['predictions']],
        incidents: [['ops', 'incidents'], ['incidents'], ['ops', 'analytics']],
        releases: [['ops', 'releases'], ['ops', 'analytics']],
        security: [['ops', 'security']],
        services: [['sre', 'services'], ['sre', 'alerts'], ['sre', 'metrics-summary']],
        team: [['members']],
        github: [['github']],
        agents: [['ai', 'runs'], ['ai', 'actions']],
        coder: [['coder', 'sessions'], ['ai'], ['approvals']],
        workflows: [['workflows'], ['ai']],
        brain: [['brain']],
        enterprise: [['enterprise']],
      };
      const keys = map[cat] || [['projects'], ['work-items'], ['sprints']];
      for (const queryKey of keys) {
        void queryClient.invalidateQueries({ queryKey });
      }
      void queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
      void queryClient.invalidateQueries({ queryKey: ['sre', 'traces'] });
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
      socket.disconnect();
      setSocketStatus('disconnected');
    };
  }, [accessToken, orgId, activeProjectId, queryClient, setSocketStatus]);
}
