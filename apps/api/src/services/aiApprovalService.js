import { env } from '../config/env.js';
import { getToolSpec } from '../jarvis/toolRegistry.js';
import { Errors } from '../utils/errors.js';
import { computePayloadHash } from '../utils/hash.js';

/**
 * Notifies the FastAPI LangGraph checkpointer to resume an interrupted HITL thread.
 * Best-effort; node approval persistence remains authoritative.
 */
export async function notifyLangGraphResume({ orgId, threadId, decision, actorId, note }) {
  if (!threadId) return null;
  try {
    const res = await fetch(`${env.AI_SERVICE_URL}/v1/agents/resume`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-service-token': env.AI_SERVICE_TOKEN,
      },
      body: JSON.stringify({
        org_id: String(orgId),
        thread_id: threadId,
        decision,
        actor_id: actorId ? String(actorId) : null,
        note: note || null,
      }),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Validates an agent-proposed HITL action against the canonical tool registry,
 * Zod input schema, and attaches canonical SHA-256 payloadHash + payloadVersion.
 */
export function validateApprovalProposal(proposed, projectId = null) {
  const actionType = String(proposed?.actionType || '');
  const tool = getToolSpec(actionType);
  if (!tool?.requiresApproval) {
    throw Errors.badRequest(`Agent proposed unregistered or non-approval tool: ${actionType || '(empty)'}`);
  }
  const rawPayload = proposed?.payload && typeof proposed.payload === 'object' ? proposed.payload : {};
  const parsed = tool.inputSchema.safeParse(rawPayload);
  if (!parsed.success) {
    throw Errors.badRequest(
      `Invalid payload for proposed ${actionType}: ${parsed.error.issues.map((issue) => issue.message).join('; ')}`
    );
  }
  const payload = { ...parsed.data };
  if (actionType === 'workitem.create') {
    if (projectId) payload.projectId = projectId;
    if (rawPayload.status === 'todo') payload.status = 'todo';
  }
  return {
    actionType,
    payload,
    riskLevel: tool.approvalRiskLevel || (tool.risk === 'R4' ? 'high_risk' : 'standard'),
    title: String(proposed?.title || payload.title || `Approved ${actionType}`).slice(0, 140),
    rationale: String(proposed?.rationale || '').slice(0, 2000),
    targetResource: proposed?.targetResource || (projectId ? `project:${projectId}` : null),
    payloadVersion: 1,
    payloadHash: computePayloadHash(payload),
  };
}
