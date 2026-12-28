import { domainToASCII } from 'node:url';
import { NextResponse, type NextRequest } from 'next/server';
import { formatAddress, parseAddress, type Address } from '@/lib/ip';
import { clientIp } from './clientIp';
import { nameState } from './dns';
import { isBlocked } from './safeNet';

// Shared plumbing for the lookup APIs: what the visitor typed, a per-visitor
// rate limit, a short cache so repeated lookups do not hit outside services
// again, and one JSON error shape.

type Query =
  | { kind: 'domain'; domain: string }
  | { kind: 'ip'; address: Address; ip: string }
  | { kind: 'asn'; asn: number };

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/** A host name in ASCII (IDN converted), or null. Needs at least one dot. */
export function normalizeDomain(input: string): string | null {
  const ascii = domainToASCII(input.trim().replace(/\.$/, '').toLowerCase());
  if (!ascii || ascii.length > 253 || !ascii.includes('.')) return null;
  return ascii.split('.').every((label) => LABEL.test(label) || label === '*') ? ascii : null;
}

/** Accepts a domain, an IP address, AS123 / 123, or a URL (its host is used). */
function parseQuery(raw: string | null): Query | null {
  let text = (raw ?? '').trim();
  if (!text || text.length > 300) return null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    try {
      text = new URL(text).hostname.replace(/^\[|\]$/g, '');
    } catch {
      return null;
    }
  }
  const asn = /^(?:as)?(\d{1,10})$/i.exec(text);
  if (asn && (/^as/i.test(text) || !text.includes('.'))) {
    const number = Number(asn[1]);
    return number > 0 && number < 2 ** 32 ? { kind: 'asn', asn: number } : null;
  }
  const address = parseAddress(text);
  if (address) return { kind: 'ip', address, ip: formatAddress(address) };
  const domain = normalizeDomain(text.replace(/\/.*$/, ''));
  return domain ? { kind: 'domain', domain } : null;
}

// Far more than a person can press, so that only a script ever meets it.
const PER_MINUTE = { name: '', limit: 300, windowMs: 60_000 };
/** For what costs this server more, or reaches back to the visitor: port checks and relay passwords. */
export const STRICT = { name: 'strict', limit: 60, windowMs: 60_000 };
const LONGEST_WINDOW_MS = 10 * 60_000;
const hits = new Map<string, number[]>();

/** True when this visitor has made too many lookups in the last minute (or more of the costly kind `name` than its own limit allows). */
export function rateLimited(request: NextRequest, { name, limit, windowMs } = PER_MINUTE): boolean {
  const { address } = clientIp(request.headers, request.headers.get('host') ?? '');
  const key = `${name}:${address ? formatAddress(address) : 'unknown'}`;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((at) => now - at < windowMs);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 10_000) {
    for (const [k, times] of hits) if (times.every((at) => now - at >= LONGEST_WINDOW_MS)) hits.delete(k);
  }
  return recent.length > limit;
}

type Entry = { expires: number; value: unknown };
const cache = new Map<string, Entry>();
const loading = new Map<string, Promise<unknown>>();
const CACHE_MAX = 2_000;

/** Run `load` once per key per `ttlMs`, also when several requests ask at the same time; failures are not cached. */
export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as T;
  const running = loading.get(key);
  if (running) return running as Promise<T>;
  const promise = load();
  loading.set(key, promise);
  try {
    const value = await promise;
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
    cache.set(key, { expires: Date.now() + ttlMs, value });
    return value;
  } finally {
    loading.delete(key);
  }
}

export function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function ok(data: unknown) {
  return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
}

/** What went wrong, when it is something the page has its own words for. (fetch() wraps the reason in `cause`.) */
function reasonOf(error: unknown): string | null {
  for (let e = error; e instanceof Error; e = e.cause) {
    if (/^registry_(none|silent)$/.test(e.message)) return e.message;
    const text = `${(e as NodeJS.ErrnoException).code ?? ''} ${e.message}`;
    if (/ENOTFOUND|ENODATA|no_address|unknown_name/.test(text)) return 'unknown_name';
    if (/^(dnssec_broken|dns_failed|world_busy|no_mail|smtp_unavailable)$/.test(e.message)) return e.message;
    if (/CERT|SELF_SIGNED|UNABLE_TO_(VERIFY|GET_ISSUER)/.test(text)) return 'certificate_invalid';
  }
  return null;
}

/**
 * Answer with what `load` returns (or the response it made itself); its errors become `failure`, or a more exact reason.
 * `domain` is the name that was connected to, if any.
 * Never 502 or 504: Cloudflare puts its own page in place of those, and the reason would be lost.
 */
export async function respond(load: () => Promise<unknown>, failure = 'lookup_failed', domain?: string): Promise<NextResponse> {
  try {
    const data = await load();
    return data instanceof NextResponse ? data : ok(data);
  } catch (error) {
    if (isBlocked(error)) return fail('blocked_address');
    const reason = reasonOf(error);
    // Connecting fails alike for a name that does not exist and for one that only has no address (toyota.co.jp has just www).
    if (reason === 'unknown_name' && domain && (await nameState(domain).catch(() => null)) === 'ok') return fail('no_address', 422);
    return fail(reason ?? failure, 422);
  }
}

/** A lookup route's GET: rate limit, parse ?q= (only the `allowed` kinds of input), then respond with what `load` finds. */
export function lookupRoute<K extends Query['kind']>(allowed: K[], load: (query: Extract<Query, { kind: K }>, request: NextRequest) => Promise<unknown>, failure?: string) {
  return async (request: NextRequest): Promise<NextResponse> => {
    if (rateLimited(request)) return fail('rate_limited', 429);
    const query = parseQuery(request.nextUrl.searchParams.get('q'));
    if (!query) return fail('invalid');
    if (!(allowed as string[]).includes(query.kind)) return fail('unsupported');
    return respond(() => load(query as Extract<Query, { kind: K }>, request), failure, query.kind === 'domain' ? query.domain : undefined);
  };
}

export async function withTimeout<T>(promise: Promise<T>, ms: number, message = 'timeout'): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
