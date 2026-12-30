import { domainToASCII } from 'node:url';
import { formatAddress, parseAddress, type Address } from '../ip.ts';
import { accepts, DIAGNOSTICS, DNS_TYPES, type Diagnostic } from '../diagnostics.ts';

type Query =
  | { kind: 'domain'; domain: string }
  | { kind: 'ip'; address: Address; ip: string }
  | { kind: 'asn'; asn: number };

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/** A host name in ASCII (IDN converted), or null. Needs at least one dot. */
function normalizeDomain(input: string): string | null {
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

/** http(s) on the default ports only. */
export function isAllowedUrl(url: URL): boolean {
  // URL leaves `port` empty for the scheme's own default port.
  return (url.protocol === 'http:' || url.protocol === 'https:') && ['', '80', '443'].includes(url.port);
}

type Input<K extends Diagnostic> = K extends 'http'
  ? { kind: 'url'; url: URL }
  : Extract<Query, { kind: (typeof DIAGNOSTICS)[K]['accepts'][number] }>;

type Options<K extends Diagnostic> = Partial<Record<(typeof DIAGNOSTICS)[K]['params'][number], string>>;
export type Prepared<K extends Diagnostic> = {
  query: Input<K>;
  target: string;
  options: Options<K>;
  domain?: string;
};

// Normalize before building cache keys. Preserve the historical defaults
// for missing/invalid selectors, IP families and propagation record types.
export function prepare<K extends Diagnostic>(tool: K, params: URLSearchParams): Prepared<K> | { error: 'invalid' | 'unsupported' } {
  const raw = params.get('q');
  if (tool === 'http') {
    const url = parseTarget(raw);
    if (!url) return { error: 'invalid' };
    return { query: { kind: 'url', url }, target: url.href, domain: url.hostname, options: {} } as Prepared<K>;
  }
  const query = parseQuery(raw);
  if (!query) return { error: 'invalid' };
  if (!accepts(tool, query.kind)) return { error: 'unsupported' };
  const target = query.kind === 'domain' ? query.domain : query.kind === 'ip' ? query.ip : `AS${query.asn}`;
  const options: Record<string, string> = {};
  const worldDns = tool === 'world' && params.get('kind') === 'dns';
  for (const key of DIAGNOSTICS[tool].params) {
    const value = params.get(key) ?? '';
    if (key === 'selector') {
      const selector = value.trim().toLowerCase();
      if (/^[a-z0-9._-]{1,63}$/.test(selector)) options.selector = selector;
    }
    if (key === 'kind') options.kind = worldDns ? 'dns' : 'ping';
    if (key === 'family' && (!worldDns && (tool !== 'world' || query.kind === 'domain')) && (value === '4' || value === '6')) options.family = value;
    if (key === 'type' && (tool === 'propagation' || worldDns)) {
      if (query.kind === 'ip') return { error: 'unsupported' };
      const type = (value || 'A').toUpperCase();
      const supported = DNS_TYPES.some((item) => item === type);
      if (!supported && tool === 'world') return { error: 'invalid' };
      options.type = supported ? type : 'A';
    }
  }
  return { query: query as Input<K>, target, options: options as Options<K>, domain: query.kind === 'domain' ? target : undefined };
}
