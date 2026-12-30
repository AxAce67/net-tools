// Only type imports from the server. The browser, CLI and route handlers
// agree on the payload associated with each diagnostic.
export type DiagnosticData = {
  check: import('./server/siteCheck').CheckData;
  stack: import('./server/stack').StackData;
  ipinfo: import('./server/lookup').IpInfoData;
  ping: import('./server/measure').PingData;
  dns: import('./server/dnsCheck').DnsData;
  propagation: import('./server/measure').PropagationData;
  whois: import('./server/rdap').WhoisData;
  ssl: import('./server/tls').SslData;
  http: import('./server/httpCheck').HttpData;
  mail: import('./server/mail').MailData;
  ipv6: import('./server/ipv6Check').Ipv6Data;
  subdomains: import('./server/subdomains').SubdomainsData;
  bgp: import('./server/bgp').BgpData;
  blacklist: import('./server/dnsbl').BlacklistData;
  route: import('./server/measure').RouteData;
  smtp: import('./server/smtp').SmtpData;
  world: import('./server/world').WorldPing | import('./server/world').WorldDns;
};

export type Diagnostic = keyof DiagnosticData;
export type Tool = Exclude<Diagnostic, 'route' | 'smtp' | 'world'>;
export type TargetKind = 'domain' | 'ip' | 'asn';
export const DNS_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT'] as const;

const domain = ['domain'] as const;
const host = ['domain', 'ip'] as const;
const network = ['domain', 'ip', 'asn'] as const;
const minute = 60_000;

// Zero disables whole-result caching. Individual data sources can still
// cache their own answers (e.g. RIPEstat or SMTP probe health).
export const DIAGNOSTICS = {
  check: { accepts: domain, ttl: 5 * minute, params: [] },
  stack: { accepts: domain, ttl: 5 * minute, params: [] },
  ipinfo: { accepts: host, ttl: minute, params: [] },
  ping: { accepts: host, ttl: 0, params: ['family'] },
  dns: { accepts: host, ttl: minute, params: [] },
  propagation: { accepts: domain, ttl: 0, params: ['type'] },
  whois: { accepts: network, ttl: 10 * minute, params: [] },
  ssl: { accepts: host, ttl: minute, params: [] },
  http: { accepts: host, ttl: minute, params: [] },
  mail: { accepts: domain, ttl: minute, params: ['selector'] },
  ipv6: { accepts: domain, ttl: minute, params: [] },
  subdomains: { accepts: domain, ttl: 60 * minute, params: [] },
  bgp: { accepts: network, ttl: 0, params: [] },
  blacklist: { accepts: host, ttl: 5 * minute, params: [] },
  route: { accepts: host, ttl: 0, params: ['family'] },
  smtp: { accepts: domain, ttl: 0, params: [] },
  world: { accepts: host, ttl: 5 * minute, params: ['kind', 'type', 'family'] },
} as const satisfies Record<Diagnostic, { accepts: readonly TargetKind[]; ttl: number; params: readonly string[] }>;

export function accepts(tool: Diagnostic, kind: TargetKind) {
  const allowed: readonly TargetKind[] = DIAGNOSTICS[tool].accepts;
  return allowed.includes(kind);
}

export function diagnosticUrl(tool: Diagnostic, query: string, extra: Record<string, string> = {}) {
  const measure = tool === 'route' || tool === 'ping';
  const params = new URLSearchParams();
  if (measure) params.set('kind', tool);
  params.set('q', query);
  for (const name of DIAGNOSTICS[tool].params) {
    if (extra[name]) params.set(name, extra[name]);
  }
  return `/api/${measure ? 'measure' : tool}?${params}`;
}

export const ERROR_STATUS = {
  invalid: 400, unsupported: 400, blocked_address: 400, not_found: 404, rate_limited: 429,
  registry_none: 422, registry_silent: 422, unknown_name: 422, no_address: 422,
  dnssec_broken: 422, dns_failed: 422, certificate_invalid: 422, connect_failed: 422,
  ct_unavailable: 503, world_busy: 422, no_mail: 422, smtp_unavailable: 422, lookup_failed: 422,
} as const;
export type DiagnosticError = keyof typeof ERROR_STATUS;
export function isDiagnosticError(value: unknown): value is DiagnosticError {
  return typeof value === 'string' && Object.hasOwn(ERROR_STATUS, value);
}

export const CACHE_HEADER = 'X-Diagnostic-Cache';
export const TIMING_HEADER = 'Server-Timing';
export type CacheState = 'hit' | 'miss' | 'shared' | 'bypass';

export function diagnosticMetadata(headers: Headers) {
  const cache = headers.get(CACHE_HEADER);
  const duration = /(?:^|,)\s*diagnostic;dur=(\d+(?:\.\d+)?)(?:,|$)/.exec(headers.get(TIMING_HEADER) ?? '');
  return {
    cache: cache === 'hit' || cache === 'shared' || cache === 'miss' || cache === 'bypass' ? cache as CacheState : null,
    serverMs: duration ? Number(duration[1]) : null,
  };
}
