import { doh, only } from './dns';
import { parseTarget } from './diagnosticInput';
import { pinnedLookup, USER_AGENT } from './safeNet';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { httpTiming } from './httpTiming';
import { withTimeout } from './timeout';

// Requests a URL the way a browser would, following redirects one hop at a
// time (each hop is checked again), and grades the security headers of the
// final response. Only ports 80 and 443; no bodies are downloaded.

const MAX_HOPS = 10;

const SECURITY_HEADERS = [
  'strict-transport-security',
  'content-security-policy',
  'x-content-type-options',
  'x-frame-options',
  'referrer-policy',
  'permissions-policy',
] as const;

type Cookie = { name: string; secure: boolean; httpOnly: boolean; sameSite: string | null };

/** Names and protections of the cookies a response sets; never their values. */
export function describeCookies(setCookie: string[]): Cookie[] {
  return setCookie.map((line) => {
    const [pair, ...attributes] = line.split(';').map((part) => part.trim());
    const has = (name: string) => attributes.some((a) => a.toLowerCase() === name);
    return {
      name: pair.split('=')[0],
      secure: has('secure'),
      httpOnly: has('httponly'),
      sameSite: attributes.find((a) => /^samesite=/i.test(a))?.slice(9) ?? null,
    };
  });
}

type Hop = {
  url: string;
  status: number;
  location: string | null;
  ms: number;
  headers: [string, string][];
  timing: ReturnType<typeof httpTiming>;
};

// One fresh connection per hop. Measure through receipt of response headers,
// including request transmission but excluding download of the page body.
async function measureHop(url: URL) {
  const start = performance.now();
  const lookup = await withTimeout(pinnedLookup(url.hostname), 5_000);
  const resolved = performance.now();
  const encrypted = url.protocol === 'https:';
  const request = encrypted ? httpsRequest : httpRequest;
  return new Promise<{ hop: Hop; cookies: Cookie[] }>((resolve, reject) => {
    let connected: number | undefined;
    let secure: number | null = null;
    const req = request(url, {
      agent: false,
      lookup,
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,*/*', 'Accept-Encoding': encrypted ? 'br, gzip, deflate' : 'gzip, deflate' },
      signal: AbortSignal.timeout(10_000),
    });
    req.once('socket', (socket) => {
      socket.once('connect', () => { connected = performance.now(); });
      if (encrypted) socket.once('secureConnect', () => { secure = performance.now(); });
    });
    req.once('error', reject);
    req.once('response', (response) => {
      const received = performance.now();
      response.destroy();
      if (connected === undefined || (encrypted && secure === null)) return reject(Error('missing_connection_events'));
      const timing = httpTiming(start, resolved, connected, secure, received);
      const headers: [string, string][] = [];
      for (const [key, value] of Object.entries(response.headers)) {
        if (key !== 'set-cookie' && typeof value === 'string') headers.push([key, value]);
      }
      const hop = {
        url: url.href, status: response.statusCode!, location: response.headers.location ?? null,
        ms: timing.total - timing.dns, timing, headers,
      };
      resolve({ hop, cookies: describeCookies(response.headers['set-cookie'] ?? []) });
    });
    req.end();
  });
}

export async function checkUrl(start: URL) {
  const hops: Hop[] = [];
  let cookies: Cookie[] = [];
  let url = start;
  for (let i = 0; i < MAX_HOPS; i++) {
    const result = await measureHop(url);
    const { hop } = result;
    cookies = result.cookies;
    hops.push(hop);
    const { location } = hop;
    if (hop.status < 300 || hop.status >= 400 || !location) break;
    // A Location that is not a valid URL ends the chain; the hops so far still count.
    const next = URL.canParse(location, url.toString()) ? parseTarget(new URL(location, url).toString()) : null;
    if (!next) break;
    url = next;
  }

  const final = hops[hops.length - 1];
  const finalHeaders = new Map(final.headers);
  // HTTP/3 is announced in a header or in DNS; this server speaks no QUIC to try it.
  const http3 =
    /\bh3(-\d+)?=/.test(finalHeaders.get('alt-svc') ?? '') ||
    (await doh(new URL(final.url).hostname, 'HTTPS').then((r) => only(r, 'HTTPS').some((a) => /alpn="?[^" ]*\bh3\b/.test(a.data))).catch(() => false));
  const csp = finalHeaders.get('content-security-policy') ?? '';
  const security = SECURITY_HEADERS.map((name) => {
    let present = finalHeaders.has(name);
    // frame-ancestors in CSP does the job of X-Frame-Options.
    if (name === 'x-frame-options' && !present && /frame-ancestors/i.test(csp)) present = true;
    if (name === 'strict-transport-security' && !final.url.startsWith('https:')) present = false;
    return { name, present, value: finalHeaders.get(name) ?? null };
  });

  return {
    start: start.toString(),
    hops,
    totalMs: hops.reduce((sum, hop) => sum + hop.timing.total, 0),
    final: { url: final.url, status: final.status, server: finalHeaders.get('server') ?? null },
    // The last address counts even when it is not opened here (another port, or too many redirects).
    httpsRedirect: start.protocol === 'http:' ? final.url.startsWith('https:') || /^https:/i.test(final.location ?? '') : null,
    security,
    http3,
    // A page meant to stop programs, not what a person in a browser gets.
    challenged: finalHeaders.has('cf-mitigated') || finalHeaders.has('x-amzn-waf-action') || [403, 429].includes(final.status),
    cookies, // set by the final response
  };
}

export type HttpData = Awaited<ReturnType<typeof checkUrl>>;
