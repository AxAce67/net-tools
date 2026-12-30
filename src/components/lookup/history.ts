import { DIAGNOSTICS, diagnosticUrl } from '../../lib/diagnostics.ts';
import { isTool, type Snapshot, type Tool } from './tools.ts';

// Stored payloads may be stale or edited. Only show them as text, never
// pass them back to a typed result renderer.
export type Entry = Pick<Snapshot<Tool>, 'tool' | 'receivedAt'> & {
  query: string;
  parameters: Record<string, string>;
  data: unknown;
};

export function target(entry: Entry) {
  return diagnosticUrl(entry.tool, entry.query, entry.parameters);
}

export function entryId(entry: Entry) {
  return target(entry) + '#' + entry.receivedAt;
}

const limit = 20;
const capacity = 1_000_000; // UTF-16 code units

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function valid(value: unknown): value is Entry {
  return record(value) && typeof value.tool === 'string' && isTool(value.tool)
    && typeof value.query === 'string' && !!value.query && record(value.parameters)
    && Object.keys(value.parameters).every((key) => (DIAGNOSTICS[value.tool as Tool].params as readonly string[]).includes(key))
    && Object.values(value.parameters).every((p) => typeof p === 'string')
    && typeof value.receivedAt === 'string' && Number.isFinite(Date.parse(value.receivedAt))
    && record(value.data);
}

export function readHistory(raw: string | null): Entry[] {
  if (!raw || raw.length > capacity) return [];
  try {
    const entries: unknown = JSON.parse(raw);
    return Array.isArray(entries) ? entries.filter(valid).slice(0, limit) : [];
  } catch {
    return [];
  }
}

export function addEntry(entries: Entry[], entry: Entry) {
  const next = [entry, ...entries.filter((item) => entryId(item) !== entryId(entry))].slice(0, limit);
  while (JSON.stringify(next).length > capacity) {
    if (next.length === 1) throw new Error('Snapshot too large');
    next.pop();
  }
  return next;
}

function fields(entry: Entry, detailed: boolean) {
  const out = new Map<string, string>();
  const dns = !detailed && (entry.tool === 'dns' || entry.tool === 'propagation');
  const http = !detailed && entry.tool === 'http';
  function visit(value: unknown, path: string, depth: number) {
    if (depth > 24) {
      out.set(path, '…');
      return;
    }
    if (Array.isArray(value) && value.length) {
      if (path === 'results' && (entry.tool === 'ping' || entry.tool === 'propagation')
        && value.every((v) => record(v) && typeof v.region === 'string' && ['jp', 'us', 'sg'].includes(v.region))
        && new Set(value.map((v) => v.region)).size === value.length) {
        value.forEach((v) => visit(v, 'results.' + v.region, depth + 1));
        return;
      }
      let items = value;
      if (dns && value.every((v) => typeof v === 'string')) items = [...value].sort();
      else if (dns && value.every((v) => record(v) && typeof v.data === 'string')) {
        items = [...value].sort((a, b) => a.data.localeCompare(b.data));
      }
      items.forEach((v, i) => visit(v, path + '[' + i + ']', depth + 1));
    } else if (record(value) && (!path || Object.keys(value).length)) {
      for (const [key, child] of Object.entries(value)) {
        if (dns && key === 'ttl') continue;
        if (http && ['timing', 'ms', 'totalMs', 'headers'].includes(key)) continue;
        visit(child, path ? path + '.' + key : key, depth + 1);
      }
    } else {
      out.set(path, JSON.stringify(value));
    }
  }
  visit(entry.data, '', 0);
  return out;
}

export function changes(saved: Entry, current: Entry, detailed = false) {
  const before = fields(saved, detailed);
  const after = fields(current, detailed);
  return Array.from(new Set([...before.keys(), ...after.keys()]))
    .filter((path) => before.get(path) !== after.get(path))
    .map((path) => ({ path, before: before.get(path), after: after.get(path) }));
}
