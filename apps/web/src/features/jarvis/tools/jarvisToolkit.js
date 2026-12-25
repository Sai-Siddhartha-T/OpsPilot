import { defineToolkit } from '@assistant-ui/react';
import { ApprovalToolUI } from '../tools/ApprovalToolUI.jsx';

/**
 * Modern assistant-ui toolkit registration (replaces deprecated makeAssistantToolUI).
 *
 * `request_human_approval` is strictly an external backend tool (`type: "backend"`):
 * LangGraph creates and pauses at the checkpoint, Node.js persists the AIActionRequest,
 * and this renderer binds solely to the authoritative TanStack Query cache via `requestId`.
 * There is NO browser-side executor.
 */
export const jarvisToolkit = defineToolkit({
  request_human_approval: {
    type: 'backend',
    render: ApprovalToolUI,
  },
});

export const jarvisToolRenderers = {
  request_human_approval: ApprovalToolUI,
};
