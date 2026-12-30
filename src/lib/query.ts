import { parseAddress, parseCidr } from './ip.ts';

// What did the visitor type? Only to pick a tool in the browser; the server
// parses the input again, strictly (src/lib/server/diagnosticInput.ts).

export type QueryKind = 'domain' | 'ip' | 'asn' | 'url' | 'cidr';

export function kindOf(input: string): QueryKind | null {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;
  if (/^as\d{1,10}$/i.test(text)) return 'asn';
  if (parseAddress(text)) return 'ip';
  if (text.includes('/') && parseCidr(text)) return 'cidr';
  const url = /^https?:\/\//i.test(text);
  const address = url ? text : `http://${text}`;
  if (!URL.canParse(address)) return null;
  const { hostname, pathname, search } = new URL(address);
  if (parseAddress(hostname)) return url ? 'url' : null; // "1.2" is not an address someone meant
  if (!/^([a-z0-9*]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]\.?$/.test(hostname)) return null;
  return url || pathname !== '/' || search ? 'url' : 'domain';
}
