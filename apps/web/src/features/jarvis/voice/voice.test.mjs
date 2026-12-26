import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  arrayBufferToBase64,
  base64ToArrayBuffer,
  float32ToPcm16Le,
  pcm16LeToFloat32,
  resampleLinear,
} from './audioUtils.js';
import { GEMINI_LIVE_WS_ENDPOINT, GeminiLiveClient } from './geminiLiveClient.js';
import { createVoiceTranscriptManager } from './voiceTranscriptManager.js';
import { convertJarvisMessage } from '../runtime/messageConverter.js';

class MockWebSocket {
  static lastInstance = null;
  constructor(url) {
    this.url = url;
    this.readyState = 1; // OPEN
    this.sent = [];
    this.closed = false;
    MockWebSocket.lastInstance = this;
  }
  send(data) {
    this.sent.push(JSON.parse(data));
  }
  close(code = 1000, reason = '') {
    this.closed = true;
    this.readyState = 3;
    if (this.onclose) this.onclose({ code, reason });
  }
}

describe('Phase 1 Gemini Live Voice — Audio Utilities', () => {
  it('converts Float32 to PCM16 LE and round-trips accurately', () => {
    const input = new Float32Array([-1.0, -0.5, 0.0, 0.5, 1.0]);
    const pcm = float32ToPcm16Le(input);
    assert.equal(pcm.byteLength, input.length * 2);

    const view = new DataView(pcm);
    assert.equal(view.getInt16(0, true), -32768);
    assert.equal(view.getInt16(8, true), 32767);

    const back = pcm16LeToFloat32(pcm);
    for (let i = 0; i < input.length; i++) {
      assert.ok(Math.abs(back[i] - input[i]) < 0.001, `sample ${i} mismatch`);
    }
  });

  it('resamples 48 kHz and 44.1 kHz to 16 kHz and passes 16 kHz through', () => {
    const s48 = new Float32Array(480);
    s48.fill(0.25);
    const out48 = resampleLinear(s48, 48000, 16000);
    assert.equal(out48.length, 160);
    assert.ok(Math.abs(out48[80] - 0.25) < 0.0001);

    const s44 = new Float32Array(441);
    const out44 = resampleLinear(s44, 44100, 16000);
    assert.equal(out44.length, 160);

    const s16 = new Float32Array(160);
    const out16 = resampleLinear(s16, 16000, 16000);
    assert.equal(out16.length, 160);
  });

  it('base64 round-trips PCM16 buffers cleanly', () => {
    const orig = float32ToPcm16Le(new Float32Array([0.1, -0.2, 0.3, -0.4]));
    const b64 = arrayBufferToBase64(orig);
    const restored = base64ToArrayBuffer(b64);
    assert.deepEqual(new Uint8Array(restored), new Uint8Array(orig));
  });
});

describe('Phase 1 Gemini Live Voice — GeminiLiveClient', () => {
  it('connects to v1beta BidiGenerateContentConstrained and waits for setupComplete', () => {
    let ready = false;
    const client = new GeminiLiveClient({
      ephemeralToken: 'auth_tokens/test_tok',
      model: 'gemini-live-1',
      systemInstruction: 'Be concise.',
      WebSocketImpl: MockWebSocket,
      onReady: () => {
        ready = true;
      },
    });
    client.connect();

    const ws = MockWebSocket.lastInstance;
    assert.equal(ws.url, `${GEMINI_LIVE_WS_ENDPOINT}?access_token=auth_tokens/test_tok`);

    ws.onopen();
    assert.equal(ready, false, 'must NOT report ready before setupComplete');
    assert.equal(ws.sent[0].setup.model, 'models/gemini-live-1');
    assert.deepEqual(ws.sent[0].setup.generationConfig.responseModalities, ['AUDIO']);
    assert.equal(ws.sent[0].setup.systemInstruction.parts[0].text, 'Be concise.');

    // Audio send before setupComplete must be blocked
    assert.equal(client.sendAudioChunk(new ArrayBuffer(32)), false);

    ws.onmessage({ data: JSON.stringify({ setupComplete: {} }) });
    assert.equal(ready, true);

    assert.equal(client.sendAudioChunk(new ArrayBuffer(32)), true);
    assert.equal(ws.sent[1].realtimeInput.audio.mimeType, 'audio/pcm;rate=16000');

    client.disconnect();
    assert.equal(ws.closed, true);
  });

  it('surfaces error when socket closes before setupComplete', () => {
    let errMsg = '';
    const client = new GeminiLiveClient({
      ephemeralToken: 'auth_tokens/test_tok',
      model: 'models/gemini-live-1',
      WebSocketImpl: MockWebSocket,
      onError: (err) => {
        errMsg = err.message;
      },
    });
    client.connect();
    MockWebSocket.lastInstance.close(1008, 'invalid token');
    assert.match(errMsg, /before setup completed/i);
    assert.match(errMsg, /invalid token/i);
  });

  it('parses incoming PCM audio, transcripts, and interrupted events', () => {
    const audioChunks = [];
    const transcripts = [];
    let interrupted = false;

    const client = new GeminiLiveClient({
      ephemeralToken: 'auth_tokens/test_tok',
      model: 'models/gemini-live-1',
      WebSocketImpl: MockWebSocket,
      onAudioChunk: (buf) => audioChunks.push(buf),
      onTranscript: (t) => transcripts.push(t),
      onInterrupted: () => {
        interrupted = true;
      },
    });
    client.connect();
    const ws = MockWebSocket.lastInstance;
    ws.onopen();
    ws.onmessage({ data: JSON.stringify({ setupComplete: {} }) });

    const samplePcm = arrayBufferToBase64(float32ToPcm16Le(new Float32Array([0.5, -0.5])));
    ws.onmessage({
      data: JSON.stringify({
        serverContent: {
          interrupted: true,
          inputTranscription: { text: 'Hello JARVIS' },
          outputTranscription: { text: 'Hi there!' },
          modelTurn: {
            parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: samplePcm } }],
          },
        },
      }),
    });

    assert.equal(interrupted, true);
    assert.equal(audioChunks.length, 1);
    assert.equal(audioChunks[0].byteLength, 4);
    assert.deepEqual(transcripts, [
      { role: 'user', text: 'Hello JARVIS' },
      { role: 'model', text: 'Hi there!' },
    ]);
    client.disconnect();
  });

  it('reports unexpected close metadata vs manual disconnect', () => {
    let closeEvt = null;
    const client = new GeminiLiveClient({
      ephemeralToken: 'auth_tokens/test_tok',
      model: 'models/gemini-live-1',
      WebSocketImpl: MockWebSocket,
      onClose: (evt) => {
        closeEvt = evt;
      },
    });
    client.connect();
    const ws = MockWebSocket.lastInstance;
    ws.onopen();
    ws.onmessage({ data: JSON.stringify({ setupComplete: {} }) });
    ws.close(1011, 'server restart');

    assert.ok(closeEvt);
    assert.equal(closeEvt.manual, false);
    assert.equal(closeEvt.wasSetup, true);
    assert.equal(closeEvt.code, 1011);

    // Manual disconnect suppresses onClose
    let manualCloseCalled = false;
    const client2 = new GeminiLiveClient({
      ephemeralToken: 'auth_tokens/test_tok',
      model: 'models/gemini-live-1',
      WebSocketImpl: MockWebSocket,
      onClose: () => {
        manualCloseCalled = true;
      },
    });
    client2.connect();
    MockWebSocket.lastInstance.onopen();
    client2.disconnect();
    assert.equal(manualCloseCalled, false);
  });

  it('sends tools in setup, parses toolCall & cancellation, and sends toolResponse', () => {
    let calls = [];
    let cancelled = [];
    const client = new GeminiLiveClient({
      ephemeralToken: 'auth_tokens/test_tok',
      model: 'models/gemini-live-1',
      tools: [{ functionDeclarations: [{ name: 'github_list_repositories' }] }],
      WebSocketImpl: MockWebSocket,
      onToolCall: (fnCalls) => {
        calls = fnCalls;
      },
      onToolCallCancellation: (ids) => {
        cancelled = ids;
      },
    });
    client.connect();
    const ws = MockWebSocket.lastInstance;
    ws.onopen();
    assert.equal(ws.sent[0].setup.tools[0].functionDeclarations[0].name, 'github_list_repositories');

    ws.onmessage({ data: JSON.stringify({ setupComplete: {} }) });
    ws.onmessage({
      data: JSON.stringify({
        toolCall: { functionCalls: [{ id: 'call_1', name: 'github_list_repositories', args: {} }] },
      }),
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].id, 'call_1');

    const sentOk = client.sendToolResponse([{ id: 'call_1', name: 'github_list_repositories', response: { ok: true } }]);
    assert.equal(sentOk, true);
    assert.equal(ws.sent[1].toolResponse.functionResponses[0].id, 'call_1');

    ws.onmessage({ data: JSON.stringify({ toolCallCancellation: { ids: ['call_1'] } }) });
    assert.deepEqual(cancelled, ['call_1']);
    client.disconnect();
  });
});

describe('Phase 2 JARVIS Voice — Transcript Turn Manager & Message Converter', () => {
  function makeMockStore() {
    const messages = [];
    return {
      messages,
      getConvId: () => 'conv-1',
      getModel: () => 'models/gemini-live-1',
      appendMessage: (_id, msg) => messages.push(msg),
      updateMessage: (_id, msgId, updater) => {
        const idx = messages.findIndex((m) => m.id === msgId);
        if (idx >= 0) messages[idx] = updater(messages[idx]);
      },
    };
  }

  it('accumulates partials, suppresses duplicates, and preserves multi-turn order', () => {
    const store = makeMockStore();
    const mgr = createVoiceTranscriptManager(store);

    // Turn 1
    mgr.handleTranscript({ role: 'user', text: 'Check API' });
    mgr.handleTranscript({ role: 'user', text: 'Check API' }); // duplicate
    mgr.handleTranscript({ role: 'user', text: 'Check API status' }); // cumulative update
    mgr.handleTranscript({ role: 'model', text: 'All systems' });
    mgr.handleTranscript({ role: 'model', text: 'are healthy.' });
    mgr.endTurn();

    // Turn 2
    mgr.handleTranscript({ role: 'user', text: 'Great thanks' });
    mgr.handleTranscript({ role: 'model', text: 'Happy to help.' });
    mgr.endTurn();

    assert.equal(store.messages.length, 4);
    assert.equal(store.messages[0].role, 'user');
    assert.equal(store.messages[0].content, 'Check API status');
    assert.equal(store.messages[0].source, 'voice');
    assert.equal(store.messages[1].role, 'assistant');
    assert.equal(store.messages[1].content, 'All systems are healthy.');
    assert.equal(store.messages[1].interrupted, false);
    assert.equal(store.messages[2].role, 'user');
    assert.equal(store.messages[2].content, 'Great thanks');
    assert.equal(store.messages[3].role, 'assistant');
    assert.equal(store.messages[3].content, 'Happy to help.');
  });

  it('marks interrupted assistant messages and starts a clean next turn', () => {
    const store = makeMockStore();
    const mgr = createVoiceTranscriptManager(store);

    mgr.handleTranscript({ role: 'user', text: 'Explain Redis' });
    mgr.handleTranscript({ role: 'model', text: 'Redis is an in-memory' });
    mgr.markInterrupted();

    assert.equal(store.messages[1].interrupted, true);

    mgr.handleTranscript({ role: 'user', text: 'Nevermind stop' });
    assert.equal(store.messages.length, 3);
    assert.equal(store.messages[2].role, 'user');
    assert.equal(store.messages[2].content, 'Nevermind stop');
  });

  it('convertJarvisMessage preserves text messages and exposes voice/interrupted metadata', () => {
    const textMsg = convertJarvisMessage({ id: 't1', role: 'user', content: 'hi' });
    assert.equal(textMsg.metadata.custom.source, 'text');

    const voiceMsg = convertJarvisMessage({
      id: 'v1',
      role: 'assistant',
      content: 'Stopped.',
      source: 'voice',
      interrupted: true,
    });
    assert.equal(voiceMsg.metadata.custom.source, 'voice');
    assert.equal(voiceMsg.metadata.custom.interrupted, true);
  });
});
