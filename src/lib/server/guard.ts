import { NextResponse, type NextRequest } from 'next/server';
import { formatAddress } from '@/lib/ip';
import { clientIp } from './clientIp';
import { nameState } from './dns';
import { ERROR_STATUS, type DiagnosticError } from '../diagnostics';
import { reasonOf } from './diagnosticError';

// Shared plumbing for the lookup APIs: what the visitor typed, a per-visitor
// rate limit and one JSON error shape.

// Far more than a person can press, so that only a script ever meets it.
const PER_MINUTE = { name: '', limit: 300, windowMs: 60_000 };
/** For what costs this server more, or reaches back to the visitor: port checks and relay passwords. */
export const STRICT = { name: 'strict', limit: 60, windowMs: 60_000 };
const LONGEST_WINDOW_MS = 10 * 60_000;
const hits = new Map<string, number[]>();

/** True when this visitor has made too many lookups in the last minute (or more of the costly kind `name` than its own limit allows). */
export function consume(request: NextRequest, { name, limit, windowMs } = PER_MINUTE) {
  const { address } = clientIp(request.headers, request.headers.get('host') ?? '');
  const key = `${name}:${address ? formatAddress(address) : 'unknown'}`;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((at) => now - at < windowMs);
  recent.push(now);
  // Only the newest limit timestamps affect the next sliding-window decision.
  hits.set(key, recent.slice(-limit));
  if (hits.size > 10_000) {
    for (const [k, times] of hits) if (times.every((at) => now - at >= LONGEST_WINDOW_MS)) hits.delete(k);
  }
  return { limited:recent.length>limit, remaining:Math.max(0,limit-recent.length) };
}
export function rateLimited(request: NextRequest, policy=PER_MINUTE) {
 return consume(request,policy).limited;
}

export function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function ok(data: unknown) {
  return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
}

/**
 * Answer with what `load` returns (or the response it made itself); its errors become `failure`, or a more exact reason.
 * `domain` is the name that was connected to, if any.
 * Never 502 or 504: Cloudflare puts its own page in place of those, and the reason would be lost.
 */
export async function respond(load: () => Promise<unknown>, failure: DiagnosticError = 'lookup_failed', domain?: string): Promise<NextResponse> {
  try {
    const data = await load();
    return data instanceof NextResponse ? data : ok(data);
  } catch (error) {
    const reason = reasonOf(error, failure);
    // Connecting fails alike for a name that does not exist and for one that only has no address (toyota.co.jp has just www).
    if (reason === 'unknown_name' && domain && (await nameState(domain).catch(() => null)) === 'ok') return fail('no_address', 422);
    return fail(reason, ERROR_STATUS[reason]);
  }
}
