import type { Region } from './agents.ts';
export type Progress = {
  region: Region;
  error?: string;
  medianMs?: number | null;
  lossPct?: number;
  values?: string[];
  rcode?: string;
  hops?: number;
};
export const streamType = 'application/x-ndjson';

export async function readProgress(stream: ReadableStream<Uint8Array>, notify: (info: Progress) => void) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) throw Error('missing result');
      pending += decoder.decode(chunk.value, { stream: true });
      const lines = pending.split('\n');
      pending = lines.pop()!;
      for (const line of lines) {
        const frame = JSON.parse(line);
        if (frame.progress) notify(frame.progress);
        else if (frame.result) return frame.result;
      }
    }
  } finally {
    reader.releaseLock();
  }
}
