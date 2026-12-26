import { create } from 'zustand';

function createConversation(title = 'New conversation') {
  const rand = Math.random().toString(36).slice(2, 8);
  return {
    id: `conv-${Date.now()}-${rand}`,
    threadId: `thread_${Date.now()}_${rand}`,
    title,
    messages: [],
    createdAt: new Date().toISOString(),
  };
}

const initialConv = createConversation('Command Session');

/**
 * UI-only Zustand store for JARVIS.
 * Server-state approvals are NEVER duplicated here — messages reference approvals
 * solely by `requestId` inside `toolCalls[]`; TanStack Query is the single source of truth.
 */
export const useJarvisStore = create((set) => ({
  width: 480,
  tenantKey: null,
  conversations: [initialConv],
  activeConversationId: initialConv.id,
  dismissedContextKeys: [],
  selectedAgent: '',
  llmProvider: 'gemini',
  streaming: false,
  activeRunId: null,
  activeStatusText: null,
  voiceStatus: 'idle',

  setWidth: (width) => set({ width: Math.min(Math.max(width, 380), 820) }),
  setSelectedAgent: (selectedAgent) => set({ selectedAgent }),
  setLlmProvider: (llmProvider) => set({ llmProvider }),
  setVoiceStatus: (voiceStatus) => set({ voiceStatus }),
  setStreaming: (streaming, activeStatusText = null, activeRunId = null) =>
    set((s) => ({
      streaming,
      activeStatusText,
      activeRunId: streaming ? activeRunId ?? s.activeRunId : null,
    })),

  resetForTenant: (tenantKey) =>
    set((s) => {
      if (s.tenantKey === tenantKey) return s;
      const fresh = createConversation('Command Session');
      return {
        tenantKey,
        conversations: [fresh],
        activeConversationId: fresh.id,
        dismissedContextKeys: [],
        streaming: false,
        activeRunId: null,
        activeStatusText: null,
      };
    }),

  dismissContextKey: (key) =>
    set((s) => ({
      dismissedContextKeys: s.dismissedContextKeys.includes(key)
        ? s.dismissedContextKeys
        : [...s.dismissedContextKeys, key],
    })),
  resetDismissedContext: () => set({ dismissedContextKeys: [] }),

  newConversation: () =>
    set((s) => {
      const conv = createConversation(`Session ${s.conversations.length + 1}`);
      return {
        conversations: [conv, ...s.conversations],
        activeConversationId: conv.id,
      };
    }),
  selectConversation: (id) => set({ activeConversationId: id }),
  clearActiveConversation: () =>
    set((s) => ({
      conversations: s.conversations.map((c) =>
        c.id === s.activeConversationId ? { ...c, messages: [] } : c
      ),
    })),

  appendMessage: (convId, message) =>
    set((s) => ({
      conversations: s.conversations.map((c) =>
        c.id === convId ? { ...c, messages: [...c.messages, message] } : c
      ),
    })),
  updateMessage: (convId, messageId, updater) =>
    set((s) => ({
      conversations: s.conversations.map((c) => {
        if (c.id !== convId) return c;
        return {
          ...c,
          messages: c.messages.map((m) => (m.id === messageId ? updater(m) : m)),
        };
      }),
    })),

  /**
   * Updates the status badge of any toolCall referencing `requestId` across conversations.
   * Never stores the full approval payload in Zustand; TanStack Query owns the record.
   */
  syncToolCallStatusByRequestId: (requestId, status, result = undefined) =>
    set((s) => ({
      conversations: s.conversations.map((c) => ({
        ...c,
        messages: c.messages.map((m) => {
          if (!Array.isArray(m.toolCalls) || m.toolCalls.length === 0) return m;
          const matches = m.toolCalls.some((tc) => tc.args?.requestId === requestId);
          if (!matches) return m;
          return {
            ...m,
            toolCalls: m.toolCalls.map((tc) => {
              if (tc.args?.requestId !== requestId) return tc;
              return {
                ...tc,
                status,
                ...(result !== undefined ? { result } : {}),
              };
            }),
          };
        }),
      })),
    })),
}));
