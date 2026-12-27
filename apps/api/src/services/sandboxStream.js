import { emitToRoom } from '../realtime/socket.js';

// Strip CSI sequences, OSC sequences, and non-printable control chars (keep \n, \r, \t)
const ANSI_CSI_PATTERN = /\u001B\[[0-?]*[ -/]*[@-~]/g;
const ANSI_OSC_PATTERN = /\u001B\][^\u0007\u001B]*(?:\u0007|\u001B\\)/g;
const CONTROL_CHAR_PATTERN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const MAX_LINE_BYTES = 4096;

/** Strips ANSI CSI/OSC escape sequences & control chars and bounds output size. */
export function sanitizeSandboxChunk(raw) {
  const clean = String(raw ?? '')
    .replace(ANSI_OSC_PATTERN, '')
    .replace(ANSI_CSI_PATTERN, '')
    .replace(CONTROL_CHAR_PATTERN, '');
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
