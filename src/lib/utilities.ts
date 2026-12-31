import { bitsOf, expandAddress, formatAddress, maskOf, parseAddress, parseCidr, reverseLabels, type Family } from './ip.ts';
import punycode from 'punycode/punycode.js';

type Interval = { family: Family; start: bigint; end: bigint };
const ip = (r: Interval, value: bigint) => formatAddress({ family: r.family, value });
const one = BigInt(1);
function interval(input: string): Interval {
  const cidr = parseCidr(input);
  if (!cidr) throw Error();
  const {
    address: { family, value },
    prefix,
  } = cidr;
  const start = value & maskOf(family, prefix);
  return { family, start, end: start + (one << BigInt(bitsOf(family) - prefix)) - one };
}

// Greedily take the largest aligned block that stays within the inclusive range.
function cover(r: Interval) {
  const result: string[] = [];
  let start = r.start;
  const bits = bitsOf(r.family);
  while (start <= r.end) {
    let size = one,
      prefix = bits;
    while (prefix > 0 && start % (size * BigInt(2)) === BigInt(0) && start + size * BigInt(2) - one <= r.end) {
      size *= BigInt(2);
      prefix--;
    }
    result.push(ip(r, start) + '/' + prefix);
    start += size;
  }
  return result;
}

export function aggregate(input: string) {
  const tokens = input.trim().split(/[\s,]+/);
  if (tokens.length > 2048) throw Error();
  const ranges = tokens.map(interval).sort((a, b) => a.family - b.family || Number(a.start - b.start));
  const merged: Interval[] = [];
  for (const r of ranges) {
    const last = merged.at(-1);
    if (last && last.family === r.family && r.start <= last.end + one) {
      if (r.end > last.end) last.end = r.end;
    } else merged.push(r);
  }
  return merged.flatMap(cover);
}
export function range(input: string) {
  const parts = input.trim().split(/\s*[-–]\s*|\s+/);
  if (parts.length === 1) {
    const r = interval(input);
    return [ip(r, r.start) + ' – ' + ip(r, r.end), String(r.end - r.start + one) + ' IP'];
  }
  const [a, b] = parts.map(parseAddress);
  if (parts.length !== 2 || !a || !b || a.family !== b.family || a.value > b.value) throw Error();
  return cover({ family: a.family, start: a.value, end: b.value });
}
export function overlap(input: string) {
  const items = input
    .trim()
    .split(/[\s,]+/)
    .map(interval);
  if (items.length !== 2) throw Error();
  const [a, b] = items;
  if (a.family !== b.family || a.end < b.start || b.end < a.start) return null;
  const equal = a.start === b.start && a.end === b.end;
  const inner = a.start >= b.start && a.end <= b.end ? a : b;
  return {
    relation: equal ? 'A = B' : inner === a ? 'A ⊂ B' : 'B ⊂ A',
    network: cover(inner)[0],
    count: String(inner.end - inner.start + one),
  };
}
export function ipv6Forms(text: string) {
  const address = parseAddress(text);
  if (address?.family !== 6) throw Error();
  return [formatAddress(address), expandAddress(address), String(address.value), reverseLabels(address) + '.ip6.arpa'];
}
export function international(text: string) {
  if (/[\s/@:#?%\\]/.test(text)) throw Error();
  const ascii = new URL('https://' + text).hostname.replace(/\.$/, '');
  if (parseAddress(ascii) || ascii.length > 253 || !ascii.split('.').every((x) => /^(?!-)[a-z0-9-]{1,63}(?<!-)$/.test(x)))
    throw Error();
  return [punycode.toUnicode(ascii), ascii];
}
export function macPrefix(text: string) {
  if (
    !/^(?:[0-9a-f]{6}(?:[0-9a-f]{6})?|[0-9a-f]{2}([:-])[0-9a-f]{2}\1[0-9a-f]{2}(?:\1[0-9a-f]{2}\1[0-9a-f]{2}\1[0-9a-f]{2})?|[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4})$/i.test(
      text,
    )
  )
    throw Error();
  const prefix = text.replace(/[-:.]/g, '').slice(0, 6).toUpperCase();
  const first = parseInt(prefix.slice(0, 2), 16);
  return { prefix, group: !!(first & 1), local: !!(first & 2) };
}

export function inspectUrl(text: string) {
  const url = new URL(text);
  if (!['http:', 'https:'].includes(url.protocol)) throw Error();
  return [
    ['Protocol', url.protocol],
    ['Host', url.hostname],
    ['Port', url.port || (url.protocol === 'https:' ? '443' : '80')],
    ['Path', decodeURIComponent(url.pathname)],
    ...Array.from(url.searchParams, ([k, v]) => ['? ' + k, v]),
    ['#', decodeURIComponent(url.hash.slice(1))],
  ];
}

export function harRows(raw: string) {
  const entries: unknown = JSON.parse(raw)?.log?.entries;
  if (!Array.isArray(entries) || entries.length > 50000) throw Error();
  return entries.map((entry) => {
    const url = new URL(entry.request.url);
    const status = entry.response.status;
    if (!Number.isInteger(status) || !Number.isFinite(entry.time) || typeof entry.request.method !== 'string') throw Error();
    return {
      ...(Number.isFinite(Date.parse(entry.startedDateTime)) ? { at: Date.parse(entry.startedDateTime) } : {}),
      ...(entry.timings
        ? {
            phases: ['blocked', 'dns', 'connect', 'ssl', 'send', 'wait', 'receive'].flatMap((name) => {
              const ms = entry.timings[name];
              return Number.isFinite(ms) && ms >= 0 ? [name + ' ' + Math.round(ms) + ' ms'] : [];
            }),
          }
        : {}),
      method: entry.request.method.slice(0, 16),
      path: ['http:', 'https:'].includes(url.protocol) ? (url.host + url.pathname).slice(0, 500) : url.protocol,
      status: Number(status),
      ms: Math.max(0, Math.round(entry.time)),
    };
  });
}
