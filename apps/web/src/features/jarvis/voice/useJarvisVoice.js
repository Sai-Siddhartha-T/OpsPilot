import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { INPUT_SAMPLE_RATE, OUTPUT_SAMPLE_RATE, Pcm24kPlaybackScheduler } from './audioUtils.js';
import { GeminiLiveClient } from './geminiLiveClient.js';

/**
 * Full-duplex JARVIS voice session manager (Phase 1):
 * - Acquires mic permission via getUserMedia and captures 16 kHz PCM16 LE mono via AudioWorklet.
 * - Fetches a constrained v1beta ephemeral token from Node API (/api/v1/voice/session).
 * - Connects directly to BidiGenerateContentConstrained and waits for `setupComplete` before
 *   reporting `listening`.
 * - Plays incoming 24 kHz PCM16 audio via a bounded sequential scheduler with instant flush.
 * - Never embeds a permanent API key or executes agent tools.
 */
export function useJarvisVoice({ onTranscript } = {}) {
  const [status, setStatus] = useState('idle'); // idle | connecting | listening | speaking | error
  const [error, setError] = useState(null);
  const [transcript, setTranscript] = useState('');
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [sessionInfo, setSessionInfo] = useState(null);

  const mediaStreamRef = useRef(null);
  const inputAudioCtxRef = useRef(null);
  const workletNodeRef = useRef(null);
  const sourceNodeRef = useRef(null);
  const playbackRef = useRef(null);
  const clientRef = useRef(null);
  const timerRef = useRef(null);
  const inactivityRef = useRef(null);
  const generationRef = useRef(0);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  const resetInactivity = useCallback((timeoutMs) => {
    clearTimeout(inactivityRef.current);
    inactivityRef.current = setTimeout(() => {
      if (clientRef.current) {
        clientRef.current.disconnect();
        clientRef.current = null;
      }
      if (playbackRef.current) {
        playbackRef.current.dispose();
        playbackRef.current = null;
      }
      if (workletNodeRef.current) {
        workletNodeRef.current.port.onmessage = null;
        workletNodeRef.current.disconnect();
        workletNodeRef.current = null;
      }
      if (sourceNodeRef.current) {
        sourceNodeRef.current.disconnect();
        sourceNodeRef.current = null;
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
      if (inputAudioCtxRef.current) {
        void inputAudioCtxRef.current.close().catch(() => {});
        inputAudioCtxRef.current = null;
      }
      clearInterval(timerRef.current);
      timerRef.current = null;
      setSessionInfo(null);
      setSessionSeconds(0);
      setStatus('idle');
    }, timeoutMs);
  }, []);

  const cleanup = useCallback(() => {
    generationRef.current += 1;
    clearInterval(timerRef.current);
    clearTimeout(inactivityRef.current);
    timerRef.current = null;
    inactivityRef.current = null;

    if (clientRef.current) {
      clientRef.current.disconnect();
      clientRef.current = null;
    }

    if (playbackRef.current) {
      playbackRef.current.dispose();
      playbackRef.current = null;
    }

    if (workletNodeRef.current) {
      workletNodeRef.current.port.onmessage = null;
      workletNodeRef.current.disconnect();
      workletNodeRef.current = null;
    }

    if (sourceNodeRef.current) {
      sourceNodeRef.current.disconnect();
      sourceNodeRef.current = null;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }

    if (inputAudioCtxRef.current) {
      const ctx = inputAudioCtxRef.current;
      inputAudioCtxRef.current = null;
      void ctx.close().catch(() => {});
    }

    setSessionInfo(null);
  }, []);

  const disconnect = useCallback(() => {
    cleanup();
    setStatus('idle');
    setSessionSeconds(0);
  }, [cleanup]);

  const interrupt = useCallback(() => {
    if (playbackRef.current) {
      playbackRef.current.flush();
    }
    setStatus((prev) => (prev === 'speaking' ? 'listening' : prev));
  }, []);

  const connect = useCallback(async () => {
    // Prevent duplicate concurrent connections
    if (clientRef.current || status === 'connecting' || status === 'listening' || status === 'speaking') {
      return;
    }

    cleanup();
    const myGen = generationRef.current;
    setError(null);
    setTranscript('');
    setStatus('connecting');

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone capture is not supported in this browser.');
      }

      // 1. Acquire microphone stream explicitly
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (myGen !== generationRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mediaStreamRef.current = stream;

      // 2. Request constrained short-lived v1beta ephemeral token from Node API
      const res = await api.post('/api/v1/voice/session', {});
      if (myGen !== generationRef.current) return;
      const session = res.data;
      if (!session?.ephemeralToken || !session?.model) {
        throw new Error('Voice session response missing ephemeral token or model.');
      }

      const timeoutMs = (session.inactivityTimeoutSeconds || 120) * 1000;
      const outputRate = session.audioFormat?.outputSampleRate || OUTPUT_SAMPLE_RATE;

      // 3. Initialize dedicated 24 kHz playback scheduler
      const playback = new Pcm24kPlaybackScheduler({
        sampleRate: outputRate,
        onDrain: () => {
          if (myGen === generationRef.current) {
            setStatus((prev) => (prev === 'speaking' ? 'listening' : prev));
          }
        },
      });
      playbackRef.current = playback;

      // 4. Initialize AudioWorklet microphone capture (16 kHz PCM16 LE mono)
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        throw new Error('Web Audio API is not supported in this browser.');
      }
      const inputCtx = new AudioCtx({ sampleRate: INPUT_SAMPLE_RATE });
      inputAudioCtxRef.current = inputCtx;
      if (inputCtx.state === 'suspended') {
        await inputCtx.resume();
      }
      if (!inputCtx.audioWorklet) {
        throw new Error('AudioWorklet is not supported in this browser.');
      }
      await inputCtx.audioWorklet.addModule('/worklets/pcm16-capture-processor.js');
      if (myGen !== generationRef.current) return;

      const sourceNode = inputCtx.createMediaStreamSource(stream);
      const workletNode = new AudioWorkletNode(inputCtx, 'pcm16-capture-processor');
      sourceNodeRef.current = sourceNode;
      workletNodeRef.current = workletNode;
      sourceNode.connect(workletNode);

      // 5. Connect to Gemini Live constrained WebSocket & WAIT for setupComplete
      const client = new GeminiLiveClient({
        ephemeralToken: session.ephemeralToken,
        model: session.model,
        systemInstruction: session.systemInstruction || '',
        responseModalities: session.responseModalities || ['AUDIO'],
        onReady: () => {
          if (myGen !== generationRef.current) return;
          setSessionInfo({
            sessionId: session.sessionId,
            model: session.model,
            expiresAt: session.expiresAt,
          });
          setStatus('listening');
          setSessionSeconds(0);
          timerRef.current = setInterval(() => {
            setSessionSeconds((s) => s + 1);
          }, 1000);
          resetInactivity(timeoutMs);
        },
        onAudioChunk: (pcmBuffer) => {
          if (myGen !== generationRef.current) return;
          setStatus('speaking');
          resetInactivity(timeoutMs);
          playback.enqueuePcm16(pcmBuffer);
        },
        onTranscript: (evt) => {
          if (myGen !== generationRef.current) return;
          const text = evt?.text || '';
          if (!text) return;
          setTranscript(text);
          resetInactivity(timeoutMs);
          if (onTranscriptRef.current) {
            onTranscriptRef.current(text, evt?.role);
          }
        },
        onInterrupted: () => {
          if (myGen !== generationRef.current) return;
          playback.flush();
          setStatus('listening');
          resetInactivity(timeoutMs);
        },
        onError: (err) => {
          if (myGen !== generationRef.current) return;
          cleanup();
          setError(err?.message || 'Gemini Live connection error.');
          setStatus('error');
        },
        onClose: () => {
          if (myGen !== generationRef.current) return;
          cleanup();
          setSessionSeconds(0);
          setStatus('idle');
        },
      });
      clientRef.current = client;

      workletNode.port.onmessage = (event) => {
        if (myGen !== generationRef.current || !clientRef.current) return;
        const chunk = event?.data;
        if (chunk instanceof ArrayBuffer && chunk.byteLength > 0) {
          clientRef.current.sendAudioChunk(chunk, INPUT_SAMPLE_RATE);
        }
      };

      client.connect();
    } catch (err) {
      if (myGen !== generationRef.current) return;
      cleanup();
      const message =
        err?.name === 'NotAllowedError'
          ? 'Microphone permission denied. Allow mic access to start a voice session.'
          : err?.message || 'Unable to start Gemini Live voice session.';
      setError(message);
      setStatus('error');
    }
  }, [cleanup, resetInactivity, status]);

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
