/**
 * Converts OpsPilot's internal Zustand message format into assistant-ui ThreadMessageLike.
 * Keeps toolCalls referenced by requestId — full approval records live strictly in TanStack Query.
 */
export function convertJarvisMessage(msg) {
  const createdAt = msg.createdAt ? new Date(msg.createdAt) : new Date();

  if (msg.role === 'user') {
    return {
      id: msg.id,
      role: 'user',
      content: [{ type: 'text', text: msg.content || '' }],
      createdAt,
      metadata: {
        custom: {
          source: msg.source || 'text',
        },
      },
    };
  }

  const content = [];

  if (msg.content) {
    content.push({ type: 'text', text: msg.content });
  }

  if (Array.isArray(msg.toolCalls)) {
    for (const tc of msg.toolCalls) {
      content.push({
        type: 'tool-call',
        toolCallId: tc.toolCallId,
        toolName: tc.toolName || 'request_human_approval',
        args: tc.args || {},
        argsText: JSON.stringify(tc.args || {}),
        ...(tc.result !== null && tc.result !== undefined ? { result: tc.result } : {}),
      });
    }
  }

  // Ensure assistant messages always have at least one content part while streaming
  if (content.length === 0) {
    content.push({ type: 'text', text: '' });
  }

  return {
    id: msg.id,
    role: 'assistant',
    content,
    createdAt,
    metadata: {
      custom: {
        agentTitle: msg.agentTitle || null,
        provider: msg.provider || null,
        model: msg.model || null,
        events: msg.events || [],
        toolResults: msg.toolResults || [],
        evidence: msg.evidence || [],
        replanningCount: msg.replanningCount || 0,
        error: msg.error || null,
        runId: msg.runId || null,
        threadId: msg.threadId || null,
        source: msg.source || 'text',
        interrupted: Boolean(msg.interrupted),
      },
    },
  };
}
