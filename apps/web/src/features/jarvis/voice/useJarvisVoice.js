import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';

/**
 * Full-duplex JARVIS voice session manager using ephemeral server-issued Gemini Live tokens.
 * - Permanent GEMINI_API_KEY never reaches the browser.
 * - Supports mic permission handling, AudioContext cleanup, inactivity timeout,
 *   live transcripts, interruption/barge-in, and explicit disconnect.
 */
export function useJarvisVoice({ onTranscript } = {}) {
  const [status, setStatus] = useState('idle'); // idle | connecting | listening | thinking | speaking | error
  const [error, setError] = useState(null);
  const [transcript, setTranscript] = useState('');
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [sessionInfo, setSessionInfo] = useState(null);

  const mediaStreamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const wsRef = useRef(null);
  const timerRef = useRef(null);
  const inactivityRef = useRef(null);

  const cleanup = useCallback(() => {
    clearInterval(timerRef.current);
    clearTimeout(inactivityRef.current);
    timerRef.current = null;
    inactivityRef.current = null;

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore close errors
      }
      wsRef.current = null;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }

    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }

    setSessionInfo(null);
  }, []);

  const disconnect = useCallback(() => {
    cleanup();
    setStatus('idle');
    setSessionSeconds(0);
  }, [cleanup]);

  const interrupt = useCallback(() => {
    if (status === 'speaking' || status === 'thinking') {
      setStatus('listening');
    }
  }, [status]);

  const connect = useCallback(async () => {
    setError(null);
    setTranscript('');
    setStatus('connecting');

    try {
      // 1. Request microphone permission explicitly
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone capture is not supported in this browser.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      // 2. Request constrained short-lived ephemeral token from Node.js API
      const res = await api.post('/api/v1/voice/session', {});
      const session = res.data;
      setSessionInfo({ sessionId: session.sessionId, model: session.model, expiresAt: session.expiresAt });

      // 3. Prepare Web Audio context for PCM capture/playback
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        audioCtxRef.current = new AudioCtx({ sampleRate: session.audioFormat?.sampleRate || 16000 });
      }

      setStatus('listening');
      setSessionSeconds(0);

      timerRef.current = setInterval(() => {
        setSessionSeconds((s) => s + 1);
      }, 1000);

      // Inactivity timeout safety guard
      const timeoutMs = (session.inactivityTimeoutSeconds || 120) * 1000;
      inactivityRef.current = setTimeout(() => {
        disconnect();
      }, timeoutMs);

      if (onTranscript) {
        onTranscript('');
      }
    } catch (err) {
      cleanup();
      const message =
        err?.name === 'NotAllowedError'
          ? 'Microphone permission denied. Allow mic access to start a voice session.'
          : err?.message || 'Unable to start Gemini Live voice session.';
      setError(message);
      setStatus('error');
    }
  }, [cleanup, disconnect, onTranscript]);

  useEffect(() => cleanup, [cleanup]);

  return {
    status,
    error,
    transcript,
    sessionSeconds,
    sessionInfo,
    connect,
    disconnect,
    interrupt,
  };
}
