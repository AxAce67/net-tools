// Reads the headers of an e-mail (pasted by the visitor) entirely in the
// browser: the hops it took (Received), the delay at each one, and what the
// receiving server concluded about SPF, DKIM and DMARC. Nothing is sent anywhere.

export type Header = { name: string; value: string };
export type Hop = { from: string | null; by: string | null; with: string | null; ip: string | null; date: Date | null; delay: number | null };
export type AuthResult = { method: 'spf' | 'dkim' | 'dmarc' | 'arc'; result: string; detail: string | null };

/** Split raw header text into (name, value), joining folded lines. Stops at the first blank line (the body). */
export function parseHeaders(raw: string): Header[] {
  const headers: Header[] = [];
  for (const line of raw.replace(/\r\n?/g, '\n').split('\n')) {
    if (line.trim() === '') {
      if (headers.length) break;
      continue;
    }
    if (/^[ \t]/.test(line) && headers.length) {
      headers[headers.length - 1].value += ` ${line.trim()}`;
      continue;
    }
    const colon = line.indexOf(':');
    if (colon > 0 && !/\s/.test(line.slice(0, colon))) headers.push({ name: line.slice(0, colon), value: line.slice(colon + 1).trim() });
  }
  return headers;
}

/** Decode =?charset?B|Q?...?= words (subjects and names are often encoded). */
export function decodeWords(text: string): string {
  return text.replace(/=\?([^?]+)\?([bqBQ])\?([^?]*)\?=(\s+(?==\?))?/g, (_, charset: string, encoding: string, data: string) => {
    try {
      const bytes =
        encoding.toUpperCase() === 'B'
          ? Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
          : Uint8Array.from(data.replace(/_/g, ' ').replace(/=([0-9A-Fa-f]{2})/g, (__, h: string) => String.fromCharCode(parseInt(h, 16))), (c) => c.charCodeAt(0));
      return new TextDecoder(charset.toLowerCase()).decode(bytes);
    } catch {
      return data;
    }
  });
}

const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/;
const IPV6 = /\b(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{0,4}\b|\b(?:[0-9a-f]{1,4}:)+:(?:[0-9a-f]{1,4}:?)*\b/i;

function firstIp(text: string): string | null {
  // "from helo-name (reverse-name [address])": the address in the brackets
  // inside the parentheses is the peer the server actually saw; the name
  // before them is only what the sender claimed.
  const candidates = [...text.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]).concat(text);
  for (const part of candidates) {
    const bracketed = /\[(?:IPv6:)?([0-9a-fA-F:.]+)\]/.exec(part)?.[1];
    if (bracketed && (IPV4.test(bracketed) || bracketed.includes(':'))) return bracketed;
  }
  return IPV4.exec(text)?.[0] ?? IPV6.exec(text)?.[0] ?? null;
}

function parseDate(text: string): Date | null {
  const date = new Date(text.replace(/\s*\([^)]*\)\s*$/, '').trim());
  return Number.isNaN(date.getTime()) ? null : date;
}

/** The Received headers in the order the mail travelled (oldest first), with the delay before each hop. */
export function parseHops(headers: Header[]): Hop[] {
  const received = headers.filter((h) => h.name.toLowerCase() === 'received').reverse();
  const hops: Hop[] = received.map((h) => {
    const semicolon = h.value.lastIndexOf(';');
    const body = semicolon >= 0 ? h.value.slice(0, semicolon) : h.value;
    const fromPart = /\bfrom\s+(.*?)(?=\s+by\s|\s+with\s|\s+id\s|\s+for\s|$)/i.exec(body)?.[1] ?? null;
    return {
      from: fromPart ? fromPart.split(/\s/)[0] : null,
      by: /\bby\s+(\S+)/i.exec(body)?.[1] ?? null,
      with: /\bwith\s+(\S+)/i.exec(body)?.[1] ?? null,
      ip: fromPart ? firstIp(fromPart) : null,
      date: semicolon >= 0 ? parseDate(h.value.slice(semicolon + 1)) : null,
      delay: null,
    };
  });
  for (let i = 1; i < hops.length; i++) {
    const before = hops[i - 1].date;
    const now = hops[i].date;
    if (before && now) hops[i].delay = Math.round((now.getTime() - before.getTime()) / 1000);
  }
  return hops;
}

/** SPF / DKIM / DMARC verdicts from Authentication-Results (the receiving server's own conclusions). */
export function parseAuth(headers: Header[]): AuthResult[] {
  const results: AuthResult[] = [];
  for (const h of headers.filter((x) => /^(arc-)?authentication-results$/i.test(x.name))) {
    for (const part of h.value.split(';').slice(1)) {
      const match = /^\s*(spf|dkim|dmarc|arc)\s*=\s*([a-z]+)\s*(.*)$/i.exec(part);
      if (!match) continue;
      const method = match[1].toLowerCase() as AuthResult['method'];
      const detail = /(?:header\.(?:d|i|from)|smtp\.(?:mailfrom|helo))=(\S+)/i.exec(match[3])?.[1] ?? null;
      if (!results.some((r) => r.method === method && r.result === match[2].toLowerCase() && r.detail === detail)) results.push({ method, result: match[2].toLowerCase(), detail });
    }
    if (results.length) break; // the first (topmost) one is from the final receiving server
  }
  return results;
}

/** The domain part of an address in a header such as From or Return-Path. */
export function domainOf(value: string | undefined): string | null {
  const match = /@([a-z0-9.-]+)/i.exec(value ?? '');
  return match ? match[1].toLowerCase().replace(/\.$/, '') : null;
}

export function analyse(raw: string) {
  const headers = parseHeaders(raw);
  const get = (name: string) => headers.find((h) => h.name.toLowerCase() === name)?.value;
  const hops = parseHops(headers);
  const dated = hops.filter((h) => h.date);
  const total = dated.length >= 2 ? Math.round((dated[dated.length - 1].date!.getTime() - dated[0].date!.getTime()) / 1000) : null;
  const sent = get('date') ? parseDate(get('date')!) : null;
  return {
    headers,
    hops,
    auth: parseAuth(headers),
    total,
    sentToFirst: sent && dated[0]?.date ? Math.round((dated[0].date.getTime() - sent.getTime()) / 1000) : null,
    summary: {
      from: get('from') ? decodeWords(get('from')!) : null,
      to: get('to') ? decodeWords(get('to')!) : null,
      subject: get('subject') ? decodeWords(get('subject')!) : null,
      date: get('date') ?? null,
      messageId: get('message-id') ?? null,
      returnPath: get('return-path') ?? null,
      replyTo: get('reply-to') ? decodeWords(get('reply-to')!) : null,
      mailer: get('x-mailer') ?? get('user-agent') ?? null,
    },
    domains: { from: domainOf(get('from')), returnPath: domainOf(get('return-path')), replyTo: domainOf(get('reply-to')) },
  };
}
