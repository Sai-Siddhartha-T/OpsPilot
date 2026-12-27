export type VoiceSessionState =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'interrupted'
  | 'reconnecting'
  | 'disconnected'
  | 'error';

export interface JarvisNavigationIntent {
  route: string;
  query?: Record<string, string>;
}

export interface JarvisMessageContract {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: string;
  source?: 'text' | 'voice';
  interrupted?: boolean;
  model?: string | null;
}

export interface ApiEnvelope<T> {
  data: T;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
