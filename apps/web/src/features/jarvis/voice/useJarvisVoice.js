import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { INPUT_SAMPLE_RATE, OUTPUT_SAMPLE_RATE, Pcm24kPlaybackScheduler } from './audioUtils.js';
import { GeminiLiveClient } from './geminiLiveClient.js';

const MAX_RECONNECT_ATTEMPTS = 2;
const RECONNECT_BACKOFF_MS = [1000, 2000];

/**
 * Full-duplex JARVIS voice session manager (Phase 1 + Phase 2):
 * - 9 accurate states: idle | connecting | listening | processing | speaking | interrupted | reconnecting | disconnected | error
 * - Integrates user/model transcription, interruption, and turn boundaries via callbacks.
 * - Handles tab visibilitychange, pagehide/beforeunload, devicechange, unmount, and bounded reconnect.
 * - Preserves Phase 1 generationRef anti-stale guard, AudioWorklet, and 24 kHz playback scheduler.
 */
export function useJarvisVoice({ onTranscript, onInterrupted, onTurnComplete, onExecuteTool } = {}) {
  const [status, setStatus] = useState('idle');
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
  const reconnectTimerRef = useRef(null);
  const reconnectAttemptsRef = useRef(0);
  const manualDisconnectRef = useRef(false);
  const generationRef = useRef(0);

  const onTranscriptRef = useRef(onTranscript);
  const onInterruptedRef = useRef(onInterrupted);
  const onTurnCompleteRef = useRef(onTurnComplete);
  const onExecuteToolRef = useRef(onExecuteTool);
  onTranscriptRef.current = onTranscript;
  onInterruptedRef.current = onInterrupted;
  onTurnCompleteRef.current = onTurnComplete;
  onExecuteToolRef.current = onExecuteTool;

  const cleanupResources = useCallback(() => {
    generationRef.current += 1;
    clearInterval(timerRef.current);
    clearTimeout(inactivityRef.current);
    clearTimeout(reconnectTimerRef.current);
    timerRef.current = null;
    inactivityRef.current = null;
    reconnectTimerRef.current = null;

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
      mediaStreamRef.current.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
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
    manualDisconnectRef.current = true;
    reconnectAttemptsRef.current = 0;
    cleanupResources();
    setStatus('disconnected');
    setSessionSeconds(0);
  }, [cleanupResources]);

  const interrupt = useCallback(() => {
    if (playbackRef.current) {
      playbackRef.current.flush();
    }
    if (onInterruptedRef.current) {
      onInterruptedRef.current();
    }
    setStatus('interrupted');
    setTimeout(() => {
      setStatus((prev) => (prev === 'interrupted' ? 'listening' : prev));
    }, 350);
  }, []);

  const resetInactivity = useCallback(
    (timeoutMs) => {
      clearTimeout(inactivityRef.current);
      inactivityRef.current = setTimeout(() => {
        manualDisconnectRef.current = true;
        cleanupResources();
        setSessionSeconds(0);
        setStatus('disconnected');
      }, timeoutMs);
    },
    [cleanupResources]
  );

  const connect = useCallback(
    async ({ isReconnect = false } = {}) => {
      if (clientRef.current) {
        return;
      }

      manualDisconnectRef.current = false;
      if (!isReconnect) {
        reconnectAttemptsRef.current = 0;
      }

      cleanupResources();
      const myGen = generationRef.current;
      setError(null);
      if (!isReconnect) {
        setTranscript('');
      }
      setStatus(isReconnect ? 'reconnecting' : 'connecting');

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

        // Detect unexpected microphone loss / unplug
        stream.getAudioTracks().forEach((track) => {
          track.onended = () => {
            if (myGen !== generationRef.current || manualDisconnectRef.current) return;
            cleanupResources();
            setError('Microphone disconnected. Check your audio device and reconnect.');
            setStatus('error');
          };
        });

        // 2. Request constrained short-lived v1beta ephemeral token from Node API
        const res = await api.post('/api/v1/voice/session', {});
        if (myGen !== generationRef.current) return;
        const session = res.data;
        if (!session?.ephemeralToken || !session?.model) {
          throw new Error('Voice session response missing ephemeral token or model.');
        }

        const timeoutMs = (session.inactivityTimeoutSeconds || 120) * 1000;
        const outputRate = session.audioFormat?.outputSampleRate || OUTPUT_SAMPLE_RATE;

        // 3. Dedicated 24 kHz PCM16 playback scheduler
        const playback = new Pcm24kPlaybackScheduler({
          sampleRate: outputRate,
          onDrain: () => {
            if (myGen === generationRef.current) {
              setStatus((prev) => (prev === 'speaking' ? 'listening' : prev));
            }
          },
        });
        playbackRef.current = playback;

        // 4. AudioWorklet microphone capture (16 kHz PCM16 LE mono)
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
          tools: session.tools || [],
          onReady: () => {
            if (myGen !== generationRef.current) return;
            reconnectAttemptsRef.current = 0;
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
            if (evt.role === 'user') {
              setStatus((prev) => (prev === 'speaking' ? prev : 'processing'));
            }
            setTranscript(text);
            resetInactivity(timeoutMs);
            if (onTranscriptRef.current) {
              onTranscriptRef.current({
                role: evt.role,
                text,
                model: session.model,
              });
            }
          },
          onInterrupted: () => {
            if (myGen !== generationRef.current) return;
            playback.flush();
            if (onInterruptedRef.current) {
              onInterruptedRef.current();
            }
            setStatus('interrupted');
            resetInactivity(timeoutMs);
            setTimeout(() => {
              if (myGen === generationRef.current) {
                setStatus((prev) => (prev === 'interrupted' ? 'listening' : prev));
              }
            }, 350);
          },
          onToolCall: async (functionCalls) => {
            if (myGen !== generationRef.current || !clientRef.current) return;
            setStatus('processing');
            resetInactivity(timeoutMs);
            const responses = [];
            let shouldDisconnectAfter = false;

            for (const call of functionCalls) {
              try {
                if (call.name === 'session_disconnect') {
                  shouldDisconnectAfter = true;
                  responses.push({
                    id: call.id,
                    name: call.name,
                    response: { ok: true, status: 'disconnecting' },
                  });
                  continue;
                }
                const out = onExecuteToolRef.current
                  ? await onExecuteToolRef.current({ id: call.id, name: call.name, args: call.args || {} })
                  : { ok: false, error: 'Tool executor is not configured' };
                responses.push({ id: call.id, name: call.name, response: out });
              } catch (err) {
                responses.push({
                  id: call.id,
                  name: call.name,
                  response: { ok: false, error: err?.message || 'Tool execution failed' },
                });
              }
            }

            if (myGen === generationRef.current && clientRef.current) {
              clientRef.current.sendToolResponse(responses);
            }
            if (shouldDisconnectAfter) {
              disconnect();
            } else if (myGen === generationRef.current) {
              setStatus((prev) => (prev === 'processing' ? 'listening' : prev));
            }
          },
          onTurnComplete: () => {
            if (myGen !== generationRef.current) return;
            if (onTurnCompleteRef.current) {
              onTurnCompleteRef.current();
            }
            setStatus((prev) => (prev === 'processing' ? 'listening' : prev));
          },
          onError: (err) => {
            if (myGen !== generationRef.current) return;
            cleanupResources();
            setError(err?.message || 'Gemini Live connection error.');
            setStatus('error');
          },
          onClose: (closeEvt) => {
            if (myGen !== generationRef.current) return;
            const canRetry =
              !manualDisconnectRef.current &&
              closeEvt?.wasSetup &&
              reconnectAttemptsRef.current < MAX_RECONNECT_ATTEMPTS;

            cleanupResources();

            if (canRetry) {
              const attempt = reconnectAttemptsRef.current;
              const delay = RECONNECT_BACKOFF_MS[attempt] ?? 2000;
              reconnectAttemptsRef.current += 1;
              setStatus('reconnecting');
              setError(`Connection dropped. Reconnecting (${attempt + 1}/${MAX_RECONNECT_ATTEMPTS})...`);
              reconnectTimerRef.current = setTimeout(() => {
                void connect({ isReconnect: true });
              }, delay);
            } else {
              setSessionSeconds(0);
              setStatus(manualDisconnectRef.current ? 'disconnected' : 'error');
              if (!manualDisconnectRef.current && closeEvt?.reason) {
                setError(`Voice session closed: ${closeEvt.reason}`);
              }
            }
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
        cleanupResources();
        const message =
          err?.name === 'NotAllowedError'
            ? 'Microphone permission denied. Allow mic access to start a voice session.'
            : err?.name === 'NotFoundError'
              ? 'No microphone detected. Connect a microphone and try again.'
              : err?.message || 'Unable to start Gemini Live voice session.';
        setError(message);
        setStatus('error');
      }
    },
    [cleanupResources, resetInactivity]
  );

  // Lifecycle listeners: tab hide, page unload, and unmount cleanup
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden && clientRef.current) {
        manualDisconnectRef.current = true;
        cleanupResources();
        setSessionSeconds(0);
        setStatus('disconnected');
      }
    };
    const handlePageHide = () => {
      manualDisconnectRef.current = true;
      cleanupResources();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      cleanupResources();
    };
  }, [cleanupResources]);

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
