import { arrayBufferToBase64, base64ToArrayBuffer } from './audioUtils.js';

export const GEMINI_LIVE_WS_ENDPOINT =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained';

/**
 * Minimal, testable Gemini Live 1 WebSocket client using server-issued ephemeral tokens.
 * - Authenticates via ?access_token=<ephemeralToken> (never encodes or logs the token).
 * - Waits for `setupComplete` before invoking `onReady`.
 * - Never embeds a permanent API key or executes agent tools.
 */
export class GeminiLiveClient {
  constructor({
    ephemeralToken,
    model,
    systemInstruction = '',
    responseModalities = ['AUDIO'],
    tools = [],
    WebSocketImpl = typeof WebSocket !== 'undefined' ? WebSocket : null,
    onReady,
    onAudioChunk,
    onTranscript,
    onToolCall,
    onToolCallCancellation,
    onInterrupted,
    onTurnComplete,
    onError,
    onClose,
  }) {
    if (!ephemeralToken) throw new Error('Ephemeral token is required');
    if (!model) throw new Error('Model is required');
    if (!WebSocketImpl) throw new Error('WebSocket implementation is unavailable');

    this.ephemeralToken = ephemeralToken;
    this.model = model.startsWith('models/') ? model : `models/${model}`;
    this.systemInstruction = systemInstruction;
    this.responseModalities = responseModalities;
    this.tools = Array.isArray(tools) ? tools : [];
    this.WebSocketImpl = WebSocketImpl;

    this.onReady = onReady;
    this.onAudioChunk = onAudioChunk;
    this.onTranscript = onTranscript;
    this.onToolCall = onToolCall;
    this.onToolCallCancellation = onToolCallCancellation;
    this.onInterrupted = onInterrupted;
    this.onTurnComplete = onTurnComplete;
    this.onError = onError;
    this.onClose = onClose;

    this.ws = null;
    this.setupComplete = false;
    this.closed = false;
  }

  connect() {
    // Do NOT encodeURIComponent the ephemeral token (per Gemini Live docs)
    const wsUrl = `${GEMINI_LIVE_WS_ENDPOINT}?access_token=${this.ephemeralToken}`;
    const ws = new this.WebSocketImpl(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      if (this.closed) return;
      const setup = {
        model: this.model,
        generationConfig: {
          responseModalities: this.responseModalities,
        },
      };
      if (this.systemInstruction) {
        setup.systemInstruction = {
          parts: [{ text: this.systemInstruction }],
        };
      }
      if (this.tools.length > 0) {
        setup.tools = this.tools;
      }
      ws.send(JSON.stringify({ setup }));
    };

    ws.onmessage = async (event) => {
      if (this.closed) return;
      try {
        let raw = event?.data;
        if (raw && typeof raw.text === 'function') {
          raw = await raw.text();
        }
        if (typeof raw !== 'string') return;
        const msg = JSON.parse(raw);
        this._handleMessage(msg);
      } catch (err) {
        if (this.onError) this.onError(err);
      }
    };

    ws.onerror = () => {
      if (this.closed) return;
      if (this.onError) {
        this.onError(new Error('Gemini Live WebSocket connection error.'));
      }
    };

    ws.onclose = (event) => {
      const wasSetup = this.setupComplete;
      const manual = this.closed;
      this.setupComplete = false;
      this.ws = null;
      if (manual) return;
      this.closed = true;
      if (!wasSetup && this.onError) {
        const reason = event?.reason ? `: ${event.reason}` : '';
        this.onError(new Error(`Gemini Live session closed before setup completed${reason}`));
      }
      if (this.onClose) {
        this.onClose({
          code: event?.code ?? 1006,
          reason: event?.reason ?? '',
          wasClean: Boolean(event?.wasClean),
          manual: false,
          wasSetup,
        });
      }
    };
  }

  _handleMessage(msg) {
    if (msg.setupComplete !== undefined) {
      this.setupComplete = true;
      if (this.onReady) this.onReady();
      return;
    }

    if (msg.toolCall?.functionCalls && Array.isArray(msg.toolCall.functionCalls)) {
      if (this.onToolCall) this.onToolCall(msg.toolCall.functionCalls);
      return;
    }

    if (msg.toolCallCancellation?.ids && Array.isArray(msg.toolCallCancellation.ids)) {
      if (this.onToolCallCancellation) this.onToolCallCancellation(msg.toolCallCancellation.ids);
      return;
    }

    const content = msg.serverContent;
    if (!content) return;

    if (content.interrupted) {
      if (this.onInterrupted) this.onInterrupted();
    }

    if (content.inputTranscription?.text && this.onTranscript) {
      this.onTranscript({ role: 'user', text: content.inputTranscription.text });
    }

    if (content.outputTranscription?.text && this.onTranscript) {
      this.onTranscript({ role: 'model', text: content.outputTranscription.text });
    }

    const parts = content.modelTurn?.parts;
    if (Array.isArray(parts)) {
      for (const part of parts) {
        const mime = part?.inlineData?.mimeType || '';
        const b64 = part?.inlineData?.data;
        if (b64 && mime.startsWith('audio/pcm') && this.onAudioChunk) {
          this.onAudioChunk(base64ToArrayBuffer(b64));
        }
        if (part?.text && this.onTranscript) {
          this.onTranscript({ role: 'model', text: part.text });
        }
      }
    }

    if (content.turnComplete && this.onTurnComplete) {
      this.onTurnComplete();
    }
  }

  sendAudioChunk(pcm16Buffer, sampleRate = 16000) {
    if (!this.ws || !this.setupComplete || this.closed || this.ws.readyState !== 1) {
      return false;
    }
    const base64Data = arrayBufferToBase64(pcm16Buffer);
    this.ws.send(
      JSON.stringify({
        realtimeInput: {
          audio: {
            mimeType: `audio/pcm;rate=${sampleRate}`,
            data: base64Data,
          },
        },
      })
    );
    return true;
  }

  sendToolResponse(functionResponses) {
    if (!this.ws || !this.setupComplete || this.closed || this.ws.readyState !== 1) {
      return false;
    }
    this.ws.send(
      JSON.stringify({
        toolResponse: {
          functionResponses,
        },
      })
    );
    return true;
  }

  disconnect(code = 1000, reason = 'client_disconnect') {
    this.closed = true;
    this.setupComplete = false;
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close(code, reason);
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }
  }
}
