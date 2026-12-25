import { emitToRoom } from '../realtime/socket.js';

const ANSI_PATTERN = /\u001B\[[0-?]*[ -/]*[@-~]/g;
const MAX_LINE_BYTES = 4096;

/** Strips ANSI escape sequences and bounds output size before streaming to browser. */
export function sanitizeSandboxChunk(raw) {
  const clean = String(raw ?? '').replace(ANSI_PATTERN, '');
  if (clean.length <= MAX_LINE_BYTES) return clean;
  return `${clean.slice(0, MAX_LINE_BYTES)}\n[truncated]\n`;
}

/**
 * Streams sanitized Docker sandbox stdout/stderr chunks strictly to the authorized org room.
 * Browser clients may observe output but never execute arbitrary container commands.
 */
export function createSandboxStreamer({ orgId, sessionId, jobId, maxLines = 400 }) {
  const buffer = [];

  const push = ({ command, stream = 'stdout', chunk, exitCode = null, status = 'running' }) => {
    const text = sanitizeSandboxChunk(chunk);
    const entry = {
      jobId,
      sessionId,
      command: command || null,
      stream,
      text,
      exitCode,
      status,
      timestamp: new Date().toISOString(),
    };
    buffer.push(entry);
    if (buffer.length > maxLines) {
      buffer.splice(0, buffer.length - maxLines);
    }
    emitToRoom(`org:${orgId}`, 'coder:output', entry);
    return entry;
  };

  return {
    push,
    getBuffer: () => [...buffer],
  };
}
