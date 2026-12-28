import { TOOLS, toolsFor, type Tool } from '../../components/lookup/tools.ts';

// "curl net.aki.sh/dns/github.com": which paths are commands for a terminal.

/** Beside the tools of the site: parts of them that a page starts with a button, and two that need no lookup. */
export const EXTRA_COMMANDS = ['route', 'smtp', 'world', 'subnet', 'port', 'help'] as const;
export type Command = Tool | (typeof EXTRA_COMMANDS)[number];

const COMMANDS: readonly string[] = [...TOOLS, ...EXTRA_COMMANDS];
const FILES = /\.(php\d?|env|xml|txt|jsonc?|m?js|css|html?|aspx?|jspx?|cgi|sql|bak|old|ya?ml|ini|conf|config|log|gz|tar|rar|7z|png|jpe?g|gif|svg|ico|webmanifest|map)$/i;

export type Call = { command: Command; target: string; locale: 'ja' | 'en' | null };

/**
 * Reads /dns/github.com, /ja/dns/github.com and /github.com (the first tool
 * for what that is). Null for anything else, such as the site's own pages.
 */
export function parseCall(pathname: string): Call | null {
  let parts: string[];
  try {
    parts = pathname.split('/').slice(1).map(decodeURIComponent);
  } catch {
    return null;
  }
  const locale = parts[0] === 'ja' || parts[0] === 'en' ? (parts.shift() as 'ja' | 'en') : null;
  if (parts[0] === 'rdap') parts[0] = 'whois'; // one tool asks both
  const [first = '', ...rest] = parts;
  // curl -L arrives with "https:/host" once the double slash has been folded.
  const target = rest.join('/').replace(/^(https?):\/+/i, '$1://');
  if (COMMANDS.includes(first)) {
    // /ja/dns and /ja/subnet are pages, and so is everything else that names no target.
    if (locale && !target && first !== 'help') return null;
    return { command: first as Command, target, locale };
  }
  if (rest.some(Boolean) || !/^as\d+$|[.:]/i.test(first) || first.startsWith('.') || FILES.test(first)) return null;
  const [tool] = toolsFor(first);
  return tool ? { command: tool, target: first, locale } : null;
}

/** The command that gives a page's answer in a terminal. Safe to paste whatever was typed: all else is percent-encoded. */
export function curlFor(tool: string, query: string, locale: string, extra: Record<string, string> = {}): string {
  const encode = (text: string) => encodeURIComponent(text).replace(/[!'()*~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  const base = `net.aki.sh/${locale === 'ja' ? 'ja/' : ''}${tool}`;
  const params = Object.entries(extra).map(([name, value]) => `${encode(name)}=${encode(value)}`);
  // A double slash in a path would be folded on the way.
  const inPath = !query.includes('//');
  const path = inPath ? `${base}/${query.split('/').map((part) => encode(part).replaceAll('%3A', ':')).join('/')}` : base;
  const search = [...(inPath ? [] : [`q=${encode(query)}`]), ...params].join('&');
  return search ? `curl '${path}?${search}'` : `curl ${path}`;
}
