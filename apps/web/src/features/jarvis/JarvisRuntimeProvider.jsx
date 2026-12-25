import { useCallback, useMemo } from 'react';
import { AssistantRuntimeProvider, useExternalStoreRuntime } from '@assistant-ui/react';
import { useJarvisStream } from './hooks/useJarvisStream.js';
import { useJarvisStore } from './JarvisStore.js';
import { convertJarvisMessage } from './runtime/messageConverter.js';

/**
 * Bridges OpsPilot's Zustand conversation store to assistant-ui's ExternalStoreRuntime.
 * Zustand remains the owner of messages, activeRunId, threadId, and streaming state.
 * TanStack Query remains the sole owner of AIActionRequest approval records.
 */
export function JarvisRuntimeProvider({ children }) {
  const conversations = useJarvisStore((s) => s.conversations);
  const activeId = useJarvisStore((s) => s.activeConversationId);
  const streaming = useJarvisStore((s) => s.streaming);
  const { send, stop } = useJarvisStream();

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === activeId) || conversations[0],
    [conversations, activeId]
  );

  const messages = activeConv?.messages ?? [];

  const onNew = useCallback(
    async (message) => {
      const textPart = message.content?.find((p) => p.type === 'text');
      const prompt = textPart?.text?.trim();
      if (!prompt) return;
      await send(prompt);
    },
    [send]
  );

  const onCancel = useCallback(async () => {
    stop();
  }, [stop]);

  const runtime = useExternalStoreRuntime({
    isRunning: streaming,
    messages,
    convertMessage: convertJarvisMessage,
    onNew,
    onCancel,
  });

  return <AssistantRuntimeProvider runtime={runtime}>{children}</AssistantRuntimeProvider>;
}
