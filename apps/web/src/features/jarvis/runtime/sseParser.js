/**
 * Incremental Server-Sent Events (SSE) parser.
 * Handles:
 *  - Arbitrary chunk boundaries
 *  - CRLF (\r\n) and LF (\n) line endings
 *  - Multiline `data:` fields
 *  - Heartbeat comment lines starting with `:`
 *  - Versioned JSON envelopes ({ version, eventId, type, threadId, runId, messageId, data })
 */
export function createSseParser(onEvent) {
  let buffer = '';

  const dispatchFrame = (rawFrame) => {
    const lines = rawFrame.split(/\r?\n/);
    let eventName = '';
    let id = '';
    const dataLines = [];

    for (const line of lines) {
      if (!line || line.startsWith(':')) continue;
      const colonIdx = line.indexOf(':');
      const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
      const rawValue = colonIdx === -1 ? '' : line.slice(colonIdx + 1);
      const value = rawValue.startsWith(' ') ? rawValue.slice(1) : rawValue;

      if (field === 'event') eventName = value;
      else if (field === 'id') id = value;
      else if (field === 'data') dataLines.push(value);
    }

    if (dataLines.length === 0) return;

    const rawData = dataLines.join('\n');
    let parsed;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      parsed = { raw: rawData };
    }

    onEvent({
      event: eventName || parsed?.type || 'message',
      id: id || parsed?.eventId || null,
      data: parsed,
    });
  };

  return {
    feed(chunk) {
      if (!chunk) return;
      buffer += chunk;

      while (true) {
        const match = buffer.match(/\r?\n\r?\n/);
        if (!match || match.index === undefined) break;
        const frame = buffer.slice(0, match.index);
        buffer = buffer.slice(match.index + match[0].length);
        if (frame.trim()) {
          dispatchFrame(frame);
        }
      }
    },
    flush() {
      if (buffer.trim()) {
        dispatchFrame(buffer);
      }
      buffer = '';
    },
  };
}
