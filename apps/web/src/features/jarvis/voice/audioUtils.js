/**
 * Pure PCM16 little-endian audio helpers and bounded 24 kHz playback scheduler
 * for Gemini Live API browser audio.
 */

export const INPUT_SAMPLE_RATE = 16000;
export const OUTPUT_SAMPLE_RATE = 24000;

export function resampleLinear(input, sourceRate, targetRate = INPUT_SAMPLE_RATE) {
  if (!input || input.length === 0) return new Float32Array(0);
  if (sourceRate === targetRate) return new Float32Array(input);
  const ratio = sourceRate / targetRate;
  const outLen = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[idx] || 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] || s0;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

export function float32ToPcm16Le(input) {
  const buffer = new ArrayBuffer(input.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < input.length; i++) {
    const clamped = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  return buffer;
}

export function pcm16LeToFloat32(buffer) {
  const view = buffer instanceof DataView
    ? buffer
    : buffer instanceof ArrayBuffer
      ? new DataView(buffer)
      : new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const sampleCount = Math.floor(view.byteLength / 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return out;
}

export function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
}

export function base64ToArrayBuffer(base64) {
  if (typeof atob === 'function') {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }
  const buf = Buffer.from(base64, 'base64');
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

/**
 * Bounded sequential PCM16 24 kHz playback scheduler.
 * - Uses a dedicated playback AudioContext (or resamples gracefully when hardware differs).
 * - Schedules non-overlapping AudioBufferSourceNode instances.
 * - Exposes instant flush() for barge-in/interruption.
 */
export class Pcm24kPlaybackScheduler {
  constructor({ sampleRate = OUTPUT_SAMPLE_RATE, maxQueuedSources = 64, onDrain } = {}) {
    this.sampleRate = sampleRate;
    this.maxQueuedSources = maxQueuedSources;
    this.onDrain = onDrain;
    this.audioCtx = null;
    this.nextStartTime = 0;
    this.activeSources = new Set();
    this.disposed = false;
  }

  _ensureContext() {
    if (this.disposed) return null;
    if (!this.audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.audioCtx = new AudioCtx({ sampleRate: this.sampleRate });
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  enqueuePcm16(pcmBuffer) {
    const ctx = this._ensureContext();
    if (!ctx || !pcmBuffer || pcmBuffer.byteLength < 2) return;

    // Bound memory if server ever sends an unbounded burst
    if (this.activeSources.size >= this.maxQueuedSources) {
      const oldest = this.activeSources.values().next().value;
      if (oldest) {
        try {
          oldest.stop();
        } catch {
          // ignore
        }
        oldest.disconnect();
        this.activeSources.delete(oldest);
      }
    }

    const floatSamples = pcm16LeToFloat32(pcmBuffer);
    const buffer = ctx.createBuffer(1, floatSamples.length, this.sampleRate);
    buffer.getChannelData(0).set(floatSamples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.015, this.nextStartTime);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(source);
    source.onended = () => {
      source.disconnect();
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && !this.disposed && this.onDrain) {
        this.onDrain();
      }
    };
    source.start(startAt);
  }

  flush() {
    for (const source of this.activeSources) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // ignore
      }
      source.disconnect();
    }
    this.activeSources.clear();
    this.nextStartTime = this.audioCtx ? this.audioCtx.currentTime : 0;
  }

  dispose() {
    this.disposed = true;
    this.flush();
    if (this.audioCtx) {
      const ctx = this.audioCtx;
      this.audioCtx = null;
      void ctx.close().catch(() => {});
    }
  }
}
