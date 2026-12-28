import { lookup as dnsLookup } from 'node:dns/promises';
import type { LookupFunction } from 'node:net';
import { Agent, fetch as undiciFetch, type Response } from 'undici';
import { classify, parseAddress } from '@/lib/ip';

// The SSL and HTTP checks open connections to hosts that visitors type in.
// They must never reach this server's own network (Docker, Tailscale, the
// cloud metadata service, localhost), so every name is resolved here, every
// answer must be a global address, and the connection goes to exactly the
// address that was checked (no second DNS lookup an attacker could change).
// HTTP requests to such hosts go through safeFetch(), which does all of that.

export class BlockedAddressError extends Error {
  constructor() {
    super('blocked_address');
  }
}

/** Did a request fail because the host is not a public address? (fetch() wraps the reason in `cause`.) */
export function isBlocked(error: unknown): boolean {
  for (let e = error; e instanceof Error; e = e.cause) if (e.message === 'blocked_address') return true;
  return false;
}

/** http(s) on the default ports only. */
export function isAllowedUrl(url: URL): boolean {
  // URL leaves `port` empty for the scheme's own default port.
  return (url.protocol === 'http:' || url.protocol === 'https:') && ['', '80', '443'].includes(url.port);
}

/** All addresses of `host` (or `host` itself if it is an IP), only if every one is global. */
export async function resolvePublic(host: string): Promise<{ address: string; family: 4 | 6 }[]> {
  const literal = parseAddress(host);
  const answers = literal
    ? [{ address: host.replace(/^\[|\]$/g, ''), family: literal.family }]
    : (await dnsLookup(host, { all: true, verbatim: true })).map((a) => ({ address: a.address, family: a.family as 4 | 6 }));
  if (!answers.length) throw new Error('no_address');
  // IPv4 first: the server's container has no IPv6 route.
  answers.sort((a, b) => a.family - b.family);
  for (const answer of answers) {
    const parsed = parseAddress(answer.address);
    if (!parsed || classify(parsed) !== 'global') throw new BlockedAddressError();
  }
  return answers;
}

/** A net/tls `lookup` that only ever returns checked global addresses.
 * Node skips `lookup` when the host is already an IP address, so callers must
 * also run resolvePublic() on the host before connecting (see assertPublic). */
export const safeLookup: LookupFunction = (hostname, options, callback) => {
  resolvePublic(hostname)
    .then((answers) => {
      if (options.all) {
        (callback as unknown as (err: null, addresses: { address: string; family: number }[]) => void)(null, answers);
      } else {
        callback(null, answers[0].address, answers[0].family);
      }
    })
    .catch((error: Error) => callback(Object.assign(error, { code: 'EBLOCKED' }) as NodeJS.ErrnoException, '', 0));
};

/** undici dispatcher for fetch(): checked addresses, short timeouts, no keep-alive reuse. */
const safeDispatcher = new Agent({
  connect: { lookup: safeLookup, timeout: 8_000 },
  headersTimeout: 10_000,
  bodyTimeout: 10_000,
  keepAliveTimeout: 1,
  connections: 50,
});

/** Throws BlockedAddressError unless `host` (name or IP literal) is entirely global. */
export async function assertPublic(host: string): Promise<void> {
  await resolvePublic(host.replace(/^\[|\]$/g, ''));
}

const USER_AGENT = 'Mozilla/5.0 (compatible; net.aki.sh/1.0; +https://net.aki.sh)';

/** GET a URL a visitor chose. Redirects are not followed: the caller must check each hop. */
export async function safeFetch(url: URL, { accept = '*/*', timeoutMs = 10_000 } = {}): Promise<Response> {
  await assertPublic(url.hostname);
  return undiciFetch(url, {
    redirect: 'manual',
    dispatcher: safeDispatcher,
    headers: { 'User-Agent': USER_AGENT, Accept: accept },
    signal: AbortSignal.timeout(timeoutMs),
  });
}

/** Drop a response without downloading its body. */
export async function discard(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => {});
}

/** Read at most `limit` bytes of a response as text, then stop the download. */
export async function readLimited(response: Response, limit: number): Promise<string> {
  return (await readBytes(response, limit)).toString('utf8');
}

export async function readBytes(response: Response, limit: number): Promise<Buffer> {
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  await reader.cancel().catch(() => {});
  return Buffer.concat(chunks).subarray(0, limit);
}
