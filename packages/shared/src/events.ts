export const SOCKET_EVENTS = {
  JOIN_ROOM: 'room:join',
  LEAVE_ROOM: 'room:leave',
  WORKITEM_CREATED: 'workitem:created',
  WORKITEM_UPDATED: 'workitem:updated',
  WORKITEM_DELETED: 'workitem:deleted',
  SPRINT_UPDATED: 'sprint:updated',
  COMMENT_CREATED: 'comment:created',
  NOTIFICATION_CREATED: 'notification:created',
  AI_RUN_EVENT: 'ai:run_event',
  AI_ACTION_REQUESTED: 'ai:action_requested',
  AI_ACTION_UPDATED: 'ai:action_updated',
  GITHUB_SYNCED: 'github:synced',
  GITHUB_WEBHOOK_RECEIVED: 'github:webhook_received',
  GITHUB_PR_UPDATED: 'github:pr_updated',
} as const;

export type SocketEventName = (typeof SOCKET_EVENTS)[keyof typeof SOCKET_EVENTS];

export interface TenantRoomPayload {
  scope: 'workspace' | 'project';
  id: string;
}
