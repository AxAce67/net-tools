import { isAllowedUrl } from './diagnosticInput';
import { discard, readLimited, safeFetch } from './safeNet';

// The start of a web page, for the "what is behind this site" check: its
// headers, the names (only) of the cookies it sets, and up to 256 KB of HTML.
// Same safety rules as the HTTP check: public addresses, ports 80/443.

const LIMIT = 256 * 1024;

export async function fetchPage(url: URL) {
  const response = await safeFetch(url, { accept: 'text/html,*/*' });
  const headers = new Map([...response.headers.entries()].filter(([name]) => name !== 'set-cookie'));
  const cookieNames = response.headers.getSetCookie().map((c) => c.split('=')[0].trim()).filter(Boolean);
  let html = '';
  if ((headers.get('content-type') ?? '').includes('html')) html = await readLimited(response, LIMIT);
  else await discard(response);
  return { status: response.status, headers, cookieNames, html };
}

/** A small text file such as /.well-known/security.txt, or null when it is not there. */
export async function fetchText(start: URL, limit = 32 * 1024): Promise<string | null> {
  let url = start;
  // Follow redirects by hand so every hop's address is checked again
  // (Node skips the safe lookup for IP literals).
  for (let hop = 0; hop < 4; hop++) {
    const response = await safeFetch(url, { timeoutMs: 8_000 });
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      await discard(response);
      url = new URL(location, url);
      if (!isAllowedUrl(url)) return null;
      continue;
    }
    if (!response.ok || (response.headers.get('content-type') ?? '').includes('html')) {
      await discard(response);
      return null;
    }
    return readLimited(response, limit);
  }
  return null;
}
