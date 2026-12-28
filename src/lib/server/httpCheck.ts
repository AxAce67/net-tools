import { parseAddress } from '@/lib/ip';
import { doh, only } from './dns';
import { normalizeDomain } from './guard';
import { assertPublic, discard, isAllowedUrl, safeFetch } from './safeNet';

// Requests a URL the way a browser would, following redirects one hop at a
// time (each hop is checked again), and grades the security headers of the
// final response. Only ports 80 and 443; no bodies are downloaded.

const MAX_HOPS = 10;

export function parseTarget(raw: string | null): URL | null {
  let text = (raw ?? '').trim();
  if (!text || text.length > 2000) return null;
  if (!/^https?:\/\//i.test(text)) text = `https://${text}`;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!parseAddress(host) && !normalizeDomain(host)) return null;
  if (url.username || url.password) return null;
  return isAllowedUrl(url) ? url : null;
}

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

type Hop = { url: string; status: number; location: string | null; ms: number; headers: [string, string][] };

export async function checkUrl(start: URL) {
  const hops: Hop[] = [];
  let cookies: Cookie[] = [];
  let url = start;
  for (let i = 0; i < MAX_HOPS; i++) {
    await assertPublic(url.hostname); // resolves the name first, so `ms` is the request itself
    const began = performance.now();
    const response = await safeFetch(url, { accept: 'text/html,*/*' });
    const ms = Math.round(performance.now() - began);
    await discard(response);
    const headers = [...response.headers.entries()].filter(([name]) => name !== 'set-cookie');
    const location = response.headers.get('location');
    cookies = describeCookies(response.headers.getSetCookie());
    hops.push({ url: url.toString(), status: response.status, location, ms, headers });
    if (response.status < 300 || response.status >= 400 || !location) break;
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
