/**
 * Pure, deterministic multi-turn transcript accumulator bridging Gemini Live
 * transcription events into OpsPilot's existing `useJarvisStore` conversation.
 *
 * Guarantees:
 * - No separate conversation store (uses store's appendMessage/updateMessage).
 * - Preserves message ordering (user before model per turn).
 * - Deduplicates repeated/identical chunks within the active turn.
 * - Handles partial streaming deltas and final/interrupted turn boundaries.
 */
export function createVoiceTranscriptManager({ getConvId, appendMessage, updateMessage, getModel }) {
  let turnSeq = 0;
  let activeUserMsgId = null;
  let activeModelMsgId = null;
  let lastUserChunk = '';
  let lastModelChunk = '';
  let userText = '';
  let modelText = '';

  function nextId(role) {
    turnSeq += 1;
    return `voice-${role}-${Date.now()}-${turnSeq}`;
  }

  function mergeDelta(existing, incoming) {
    const chunk = String(incoming || '').trim();
    if (!chunk) return existing;
    if (!existing) return chunk;
    // Exact duplicate or suffix already present
    if (chunk === existing || existing.endsWith(chunk)) return existing;
    // Cumulative replacement (provider re-sent full phrase)
    if (chunk.startsWith(existing)) return chunk;
    return `${existing} ${chunk}`;
  }

  function handleTranscript({ role, text }) {
    const convId = getConvId();
    if (!convId || !text || !String(text).trim()) return null;

    const normalizedRole = role === 'user' ? 'user' : 'assistant';
    const trimmed = String(text).trim();

    if (normalizedRole === 'user') {
      if (trimmed === lastUserChunk && activeUserMsgId) return activeUserMsgId;
      lastUserChunk = trimmed;
      userText = mergeDelta(userText, trimmed);

      if (!activeUserMsgId) {
        activeUserMsgId = nextId('user');
        appendMessage(convId, {
          id: activeUserMsgId,
          role: 'user',
          content: userText,
          source: 'voice',
          createdAt: new Date().toISOString(),
        });
      } else {
        const targetId = activeUserMsgId;
        const snapshot = userText;
        updateMessage(convId, targetId, (m) => ({
          ...m,
          content: snapshot,
        }));
      }
      return activeUserMsgId;
    }

    // Assistant turn
    if (trimmed === lastModelChunk && activeModelMsgId) return activeModelMsgId;
    lastModelChunk = trimmed;
    modelText = mergeDelta(modelText, trimmed);

    if (!activeModelMsgId) {
      activeModelMsgId = nextId('assistant');
      appendMessage(convId, {
        id: activeModelMsgId,
        role: 'assistant',
        content: modelText,
        source: 'voice',
        agentTitle: 'JARVIS Voice',
        provider: 'gemini-live',
        model: getModel?.() || null,
        interrupted: false,
        events: [],
        toolCalls: [],
        createdAt: new Date().toISOString(),
      });
    } else {
      const targetId = activeModelMsgId;
      const snapshot = modelText;
      updateMessage(convId, targetId, (m) => ({
        ...m,
        content: snapshot,
      }));
    }
    return activeModelMsgId;
  }

  function markInterrupted() {
    const convId = getConvId();
    if (convId && activeModelMsgId) {
      const targetId = activeModelMsgId;
      updateMessage(convId, targetId, (m) => ({
        ...m,
        interrupted: true,
      }));
    }
    endTurn();
  }

  function endTurn() {
    activeUserMsgId = null;
    activeModelMsgId = null;
    lastUserChunk = '';
    lastModelChunk = '';
    userText = '';
    modelText = '';
  }

  function reset() {
    endTurn();
  }

  return {
    handleTranscript,
    markInterrupted,
    endTurn,
    reset,
  };
}
