import { readProgress, streamType, type Progress } from '../../lib/progress.ts';
import {
  accepts,
  diagnosticMetadata,
  diagnosticUrl,
  isDiagnosticError,
  type Diagnostic,
  type DiagnosticData,
  type DiagnosticError,
  type Tool,
} from '../../lib/diagnostics.ts';
export type { Tool } from '../../lib/diagnostics.ts';
import { kindOf, type QueryKind } from '../../lib/query.ts';

export const TOOLS = [
  'check',
  'stack',
  'ipinfo',
  'ping',
  'dns',
  'propagation',
  'whois',
  'ssl',
  'http',
  'mail',
  'ipv6',
  'subdomains',
  'bgp',
  'blacklist',
] as const;

export function isTool(value: string): value is Tool {
  return (TOOLS as readonly string[]).includes(value);
}

/** The tools for what was typed, the most useful first. */
export function toolsFor(query: string): Tool[] {
  const kind = kindOf(query);
  if (kind === null || kind === 'cidr') return [];
  const host = kind === 'url' ? new URL(/^https?:/i.test(query.trim()) ? query.trim() : `http://${query.trim()}`).hostname : '';
  const target = kind !== 'url' ? kind : kindOf(host.replace(/^\[|\]$/g, '')) === 'ip' ? 'ip' : 'domain';
  const first: Record<Exclude<QueryKind, 'cidr'>, Tool> = { domain: 'check', ip: 'ipinfo', asn: 'bgp', url: 'http' };
  const fitting = TOOLS.filter((tool) => accepts(tool, target));
  return [first[kind], ...fitting.filter((tool) => tool !== first[kind])];
}

/** How the list of tools is divided. The local tools have pages of their own. */
export const LABS = [
  'dnscompare',
  'caa',
  'zone',
  'headers',
  'csp',
  'cookies',
  'robots',
  'sitemap',
  'ogp',
  'socket',
  'vlsm',
  'cron', 'epoch', 'v6split', 'ipformat',
  'mss',
  'bdp',
  'asncompare',
  'spf',
  'dmarc',
  'dkim',
  'bimi',
  'mtasts',
] as const;
export type Lab = (typeof LABS)[number];
export const UTILITIES = [
  ...LABS,
  'expiry',
  'aggregate',
  'range',
  'overlap',
  'ipv6format',
  'mac',
  'idn',
  'url',
  'har',
  'resolvers',
  'delegation',
] as const;
export type Utility = (typeof UTILITIES)[number];
export function isUtility(id: string): id is Utility {
  return UTILITIES.some((item) => item === id);
}
export const EXTRA_TOOLS = [...UTILITIES, 'mailheader', 'subnet', 'transfer', 'dnssec', 'rpki', 'certificate'] as const;
export type ExtraTool = (typeof EXTRA_TOOLS)[number];
export function isExtraTool(id: Tool | ExtraTool): id is ExtraTool {
  return EXTRA_TOOLS.some((tool) => tool === id);
}
export const TOOL_GROUPS: {
  id: 'overview' | 'name' | 'network' | 'server' | 'mail' | 'calc' | 'routing' | 'analysis' | 'tls';
  tools: (Tool | ExtraTool)[];
}[] = [
  { id: 'overview', tools: ['check', 'stack'] },
  { id: 'server', tools: ['http', 'url', 'robots', 'sitemap', 'ogp', 'socket'] },
  { id: 'tls', tools: ['ssl', 'certificate', 'expiry'] },
  { id: 'analysis', tools: ['har', 'headers', 'csp', 'cookies'] },
  { id: 'routing', tools: ['bgp', 'rpki', 'asncompare'] },
  {
    id: 'name',
    tools: ['dns', 'dnssec', 'propagation', 'resolvers', 'delegation', 'idn', 'whois', 'subdomains', 'dnscompare', 'caa', 'zone'],
  },
  { id: 'network', tools: ['ipinfo', 'ping', 'ipv6', 'ipv6format', 'mac'] },
  { id: 'mail', tools: ['mail', 'blacklist', 'mailheader', 'spf', 'dmarc', 'dkim', 'bimi', 'mtasts'] },
  { id: 'calc', tools: ['subnet', 'aggregate', 'range', 'overlap', 'transfer', 'vlsm', 'cron', 'epoch', 'v6split', 'ipformat', 'mss', 'bdp'] },
];

/** Shown under an empty search box. */
export const EXAMPLES: Record<Tool, string[]> = {
  check: ['aki.sh', 'github.com'],
  stack: ['aki.sh', 'vercel.com', 'wordpress.org'],
  ipinfo: ['1.1.1.1', '8.8.8.8', 'github.com'],
  ping: ['1.1.1.1', 'github.com', 'aki.sh'],
  propagation: ['aki.sh', 'github.com'],
  ipv6: ['google.com', 'aki.sh'],
  subdomains: ['aki.sh', 'github.com'],
  dns: ['aki.sh', 'github.com', '1.1.1.1'],
  whois: ['aki.sh', '8.8.8.8', 'AS13335'],
  ssl: ['aki.sh', 'github.com'],
  http: ['http://aki.sh', 'https://github.com'],
  mail: ['gmail.com', 'aki.sh'],
  bgp: ['1.1.1.1', 'AS13335', 'github.com'],
  blacklist: ['127.0.0.2', 'aki.sh'],
};

export type Snapshot<K extends Diagnostic> = {
  tool: K;
  data: DiagnosticData[K];
  receivedAt: string;
  elapsedMs: number;
} & ReturnType<typeof diagnosticMetadata>;

export async function fetchTool<K extends Diagnostic>(
  tool: K,
  query: string,
  extra: Record<string, string> = {},
  notify?: (info: Progress) => void,
): Promise<({ ok: true } & Snapshot<K>) | { ok: false; error: DiagnosticError }> {
  const start = performance.now();
  try {
    const stream = notify && ['ping', 'route', 'propagation'].includes(tool);
    const response = await fetch(diagnosticUrl(tool, query, extra), {
      cache: 'no-store',
      headers: stream ? { Accept: streamType } : undefined,
    });
    const body =
      stream && response.body && response.headers.get('content-type')?.startsWith(streamType)
        ? await readProgress(response.body, notify)
        : await response.json();
    if (!response.ok) return { ok: false, error: isDiagnosticError(body?.error) ? body.error : 'lookup_failed' };
    if (!body || typeof body !== 'object' || 'error' in body) return { ok: false, error: 'lookup_failed' };
    return {
      ok: true,
      tool,
      data: body,
      ...diagnosticMetadata(response.headers),
      receivedAt: new Date().toISOString(),
      elapsedMs: Math.round(performance.now() - start),
    };
  } catch {
    return { ok: false, error: 'lookup_failed' };
  }
}
