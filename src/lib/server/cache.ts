import { resultCache } from '../resultCache.ts';
import { DIAGNOSTICS, type Diagnostic, type DiagnosticData, type CacheState } from '../diagnostics.ts';
import type { Prepared } from './diagnosticInput.ts';

const results = resultCache<unknown>(2_000);

// Callers namespace keys by source and query so each key has one result type.
export function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  return results.get(key, ttlMs, load) as Promise<T>;
}

// Whole diagnostics and lower-level source caches share one capacity limit.
// JSON tuples keep option values and URL delimiters from colliding.
export function diagnosticRequest<K extends Diagnostic>(
  tool: K,
  input: Prepared<K>,
  load: () => Promise<DiagnosticData[K]>,
): { state: CacheState; result: Promise<DiagnosticData[K]> } {
  const ttl = tool === 'ipinfo' && input.query.kind === 'ip' ? 0 : DIAGNOSTICS[tool].ttl;
  const key = JSON.stringify([tool, input.query.kind, input.target, input.options]);
  const { state, result } = results.request(key, ttl, load);
  return { state, result: result as Promise<DiagnosticData[K]> };
}
