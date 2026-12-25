/**
 * Tiny Server-Sent Events encoder/parser shared by the assistant chat route
 * (server) and `useAssistantChat` (browser). Pure, dependency-free and safe to
 * import from client bundles.
 */

export type ParsedSseEvent = {
  event: string;
  data: unknown;
};

/** Encode one SSE frame (`event:` + JSON `data:` + blank line). */
export function encodeSseEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/**
 * Extract complete SSE frames from an accumulating text buffer. Returns parsed
 * events plus the remaining partial frame to prepend to the next chunk.
 */
export function extractSseEvents(buffer: string): {
  events: ParsedSseEvent[];
  rest: string;
} {
  const normalized = buffer.replace(/\r\n/g, "\n");
  const frames = normalized.split("\n\n");
  const rest = frames.pop() ?? "";
  const events: ParsedSseEvent[] = [];

  for (const frame of frames) {
    if (!frame.trim()) continue;
    let event = "message";
    const dataLines: string[] = [];
    for (const line of frame.split("\n")) {
      if (line.startsWith("event:")) {
        event = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) continue;
    try {
      events.push({ event, data: JSON.parse(dataLines.join("\n")) as unknown });
    } catch {
      // Ignore malformed frames rather than breaking the stream.
    }
  }

  return { events, rest };
}
