import { create } from 'zustand';

function createConversation(title = 'New conversation') {
  return {
    id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    messages: [],
    createdAt: new Date().toISOString(),
  };
}

const initialConv = createConversation('Command Session');

/**
 * UI-only Zustand store for JARVIS.
 * Server-state approvals are NEVER duplicated here — they live solely in TanStack Query.
 */
export const useJarvisStore = create((set) => ({
  width: 480,
  conversations: [initialConv],
  activeConversationId: initialConv.id,
  dismissedContextKeys: [],
  selectedAgent: '',
  llmProvider: 'gemini',
  streaming: false,
  activeStatusText: null,

  setWidth: (width) => set({ width: Math.min(Math.max(width, 380), 820) }),
  setSelectedAgent: (selectedAgent) => set({ selectedAgent }),
  setLlmProvider: (llmProvider) => set({ llmProvider }),
  setStreaming: (streaming, activeStatusText = null) => set({ streaming, activeStatusText }),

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
}));
