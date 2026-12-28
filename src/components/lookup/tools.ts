import { kindOf, type QueryKind } from '../../lib/query.ts';

export const TOOLS = ['check', 'stack', 'ipinfo', 'ping', 'dns', 'propagation', 'whois', 'ssl', 'http', 'mail', 'ipv6', 'subdomains', 'bgp', 'blacklist'] as const;
export type Tool = (typeof TOOLS)[number];

export function isTool(value: string): value is Tool {
  return (TOOLS as readonly string[]).includes(value);
}

// What each tool can look up, as in its API route; a URL counts as its host.
const ACCEPTS: Record<Tool, ('domain' | 'ip' | 'asn')[]> = {
  check: ['domain'],
  stack: ['domain'],
  ipinfo: ['ip', 'domain'],
  ping: ['domain', 'ip'],
  dns: ['domain', 'ip'],
  propagation: ['domain'],
  whois: ['domain', 'ip', 'asn'],
  ssl: ['domain', 'ip'],
  http: ['domain', 'ip'],
  mail: ['domain'],
  ipv6: ['domain'],
  subdomains: ['domain'],
  bgp: ['ip', 'asn', 'domain'],
  blacklist: ['domain', 'ip'],
};

/** The tools for what was typed, the most useful first. */
export function toolsFor(query: string): Tool[] {
  const kind = kindOf(query);
  if (kind === null || kind === 'cidr') return [];
  const host = kind === 'url' ? new URL(/^https?:/i.test(query.trim()) ? query.trim() : `http://${query.trim()}`).hostname : '';
  const target = kind !== 'url' ? kind : kindOf(host.replace(/^\[|\]$/g, '')) === 'ip' ? 'ip' : 'domain';
  const first: Record<Exclude<QueryKind, 'cidr'>, Tool> = { domain: 'check', ip: 'ipinfo', asn: 'bgp', url: 'http' };
  const fitting = TOOLS.filter((tool) => ACCEPTS[tool].includes(target));
  return [first[kind], ...fitting.filter((tool) => tool !== first[kind])];
}

/** How the list of tools is divided. The last two have pages of their own. */
export const TOOL_GROUPS: { id: 'overview' | 'name' | 'network' | 'server' | 'mail' | 'calc'; tools: (Tool | 'mailheader' | 'subnet')[] }[] = [
  { id: 'overview', tools: ['check', 'stack'] },
  { id: 'server', tools: ['ssl', 'http'] },
  { id: 'name', tools: ['dns', 'propagation', 'whois', 'subdomains'] },
  { id: 'network', tools: ['ipinfo', 'ping', 'bgp', 'ipv6'] },
  { id: 'mail', tools: ['mail', 'blacklist', 'mailheader'] },
  { id: 'calc', tools: ['subnet'] },
];

/** API path of the tools whose path is not simply /api/<tool>, and the extra parameters a tool reads from the page's URL. */
export const TOOL_API: Partial<Record<Tool, { path?: string; params: string[] }>> = {
  ping: { path: '/api/measure?kind=ping', params: ['family'] },
  propagation: { params: ['type'] },
  mail: { params: ['selector'] },
};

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

/** Ask one of the lookup APIs; `error` is a key of the dictionary's lookup.errors. */
export async function fetchTool<Data>(path: string, query: string, extra: Record<string, string> = {}): Promise<{ ok: true; data: Data } | { ok: false; error: string }> {
  try {
    const response = await fetch(`${path}${path.includes('?') ? '&' : '?'}${new URLSearchParams({ q: query, ...extra })}`, { cache: 'no-store' });
    const body = await response.json();
    return response.ok ? { ok: true, data: body } : { ok: false, error: body.error ?? 'lookup_failed' };
  } catch {
    return { ok: false, error: 'lookup_failed' };
  }
}
