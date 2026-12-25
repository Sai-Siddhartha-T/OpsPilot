import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { io } from 'socket.io-client';
import { SOCKET_EVENTS } from '@opspilot/shared';
import { useAuthStore } from '@/store/useAuthStore';
export function useSocketSync() {
    const accessToken = useAuthStore((s) => s.accessToken);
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
        socket.on('connect', () => {
            setSocketStatus('connected');
            if (activeProjectId) {
                socket.emit(SOCKET_EVENTS.JOIN_ROOM, { scope: 'project', id: activeProjectId });
            }
        });
        socket.on('disconnect', () => setSocketStatus('disconnected'));
        socket.on('connect_error', () => setSocketStatus('disconnected'));
        const invalidateItems = () => {
            void queryClient.invalidateQueries({ queryKey: ['work-items'] });
        };
        const invalidateSprints = () => {
            void queryClient.invalidateQueries({ queryKey: ['sprints'] });
        };
        const invalidateComments = () => {
            void queryClient.invalidateQueries({ queryKey: ['comments'] });
        };
        const invalidateGithub = () => {
            void queryClient.invalidateQueries({ queryKey: ['github'] });
        };
        const invalidateAi = () => {
            void queryClient.invalidateQueries({ queryKey: ['ai'] });
        };
        socket.on(SOCKET_EVENTS.WORKITEM_CREATED, invalidateItems);
        socket.on(SOCKET_EVENTS.WORKITEM_UPDATED, invalidateItems);
        socket.on(SOCKET_EVENTS.WORKITEM_DELETED, invalidateItems);
        socket.on(SOCKET_EVENTS.SPRINT_UPDATED, invalidateSprints);
        socket.on(SOCKET_EVENTS.COMMENT_CREATED, invalidateComments);
        socket.on(SOCKET_EVENTS.GITHUB_SYNCED, invalidateGithub);
        socket.on(SOCKET_EVENTS.GITHUB_PR_UPDATED, invalidateGithub);
        socket.on(SOCKET_EVENTS.GITHUB_WEBHOOK_RECEIVED, (evt) => {
            invalidateGithub();
            toast.info(`GitHub webhook: ${evt?.event || 'event'}`);
        });
        socket.on(SOCKET_EVENTS.AI_RUN_EVENT, invalidateAi);
        socket.on(SOCKET_EVENTS.AI_ACTION_REQUESTED, (act) => {
            invalidateAi();
            toast.warning(`HITL Approval Required: ${act?.title || 'AI Action'}`);
        });
        socket.on(SOCKET_EVENTS.AI_ACTION_UPDATED, invalidateAi);
        return () => {
            socket.disconnect();
            setSocketStatus('disconnected');
        };
    }, [accessToken, activeProjectId, queryClient, setSocketStatus]);
}
