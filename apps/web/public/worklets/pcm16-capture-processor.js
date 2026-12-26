/**
 * AudioWorkletProcessor that captures mono microphone Float32 samples,
 * linearly resamples to 16,000 Hz when needed, converts to signed PCM16 LE,
 * and posts bounded chunks (~64 ms / 1024 samples) with zero unbounded queues.
 */
const TARGET_SAMPLE_RATE = 16000;
const CHUNK_SAMPLES = 1024;
const MAX_PENDING_SAMPLES = TARGET_SAMPLE_RATE * 1; // 1 second hard cap

class Pcm16CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._pending = new Float32Array(CHUNK_SAMPLES);
    this._pendingLen = 0;
  }

  _resampleTo16k(input) {
    if (sampleRate === TARGET_SAMPLE_RATE) {
      return input;
    }
    const ratio = sampleRate / TARGET_SAMPLE_RATE;
    const outLen = Math.max(1, Math.round(input.length / ratio));
    const output = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = input[idx] || 0;
      const s1 = input[Math.min(idx + 1, input.length - 1)] || s0;
      output[i] = s0 + (s1 - s0) * frac;
    }
    return output;
  }

  _emitChunk(samples) {
    const pcmBuffer = new ArrayBuffer(samples.length * 2);
    const view = new DataView(pcmBuffer);
    for (let i = 0; i < samples.length; i++) {
      const clamped = Math.max(-1, Math.min(1, samples[i]));
      const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
      view.setInt16(i * 2, int16, true); // little-endian
    }
    this.port.postMessage(pcmBuffer, [pcmBuffer]);
  }

  process(inputs) {
    const channel = inputs?.[0]?.[0];
    if (!channel || channel.length === 0) {
      return true;
    }

    const resampled = this._resampleTo16k(channel);
    let offset = 0;

    while (offset < resampled.length) {
      const space = CHUNK_SAMPLES - this._pendingLen;
      const toCopy = Math.min(space, resampled.length - offset);
      this._pending.set(resampled.subarray(offset, offset + toCopy), this._pendingLen);
      this._pendingLen += toCopy;
      offset += toCopy;

      if (this._pendingLen >= CHUNK_SAMPLES) {
        this._emitChunk(this._pending);
        this._pendingLen = 0;
      }
      if (this._pendingLen > MAX_PENDING_SAMPLES) {
        this._pendingLen = 0;
      }
    }

    return true;
  }
}

registerProcessor('pcm16-capture-processor', Pcm16CaptureProcessor);
