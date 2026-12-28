// IPv4/IPv6 parsing and arithmetic on BigInt, shared by the server (client IP
// checks) and the browser (subnet calculator).

export type Family = 4 | 6;
export type Address = { family: Family; value: bigint };

const BITS: Record<Family, number> = { 4: 32, 6: 128 };

export function bitsOf(family: Family): number {
  return BITS[family];
}

function parseV4(text: string): bigint | null {
  const parts = text.split('.');
  if (parts.length !== 4) return null;
  let value = BigInt(0);
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n > 255 || (part.length > 1 && part.startsWith('0'))) return null;
    value = (value << BigInt(8)) | BigInt(n);
  }
  return value;
}

function parseV6(text: string): bigint | null {
  let input = text.toLowerCase();
  const zone = input.indexOf('%');
  if (zone >= 0) input = input.slice(0, zone);

  // A trailing dotted IPv4 (::ffff:192.0.2.1) counts as the last two groups.
  const lastColon = input.lastIndexOf(':');
  if (input.slice(lastColon + 1).includes('.')) {
    const v4 = parseV4(input.slice(lastColon + 1));
    if (v4 === null) return null;
    input = `${input.slice(0, lastColon + 1)}${(v4 >> BigInt(16)).toString(16)}:${(v4 & BigInt(0xffff)).toString(16)}`;
  }

  const halves = input.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;

  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill('0'), ...tail];
  let value = BigInt(0);
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    value = (value << BigInt(16)) | BigInt(parseInt(group, 16));
  }
  return value;
}

export function parseAddress(text: string): Address | null {
  const trimmed = text.trim().replace(/^\[|\]$/g, '');
  if (trimmed.includes(':')) {
    const value = parseV6(trimmed);
    return value === null ? null : { family: 6, value };
  }
  const value = parseV4(trimmed);
  return value === null ? null : { family: 4, value };
}

export function formatAddress({ family, value }: Address): string {
  if (family === 4) {
    return [BigInt(24), BigInt(16), BigInt(8), BigInt(0)].map((shift) => ((value >> shift) & BigInt(0xff)).toString()).join('.');
  }
  // RFC 5952: IPv4-mapped addresses keep the dotted quad (::ffff:192.0.2.1).
  if (value >> BigInt(32) === BigInt(0xffff)) return `::ffff:${formatAddress({ family: 4, value: value & BigInt(0xffffffff) })}`;
  const groups = Array.from({ length: 8 }, (_, i) => Number((value >> BigInt(112 - i * 16)) & BigInt(0xffff)));
  // RFC 5952: compress the longest run (2+) of zero groups, the first one on a tie.
  let bestStart = -1;
  let bestLength = 1;
  for (let i = 0; i < 8; ) {
    if (groups[i] !== 0) {
      i++;
      continue;
    }
    let j = i;
    while (j < 8 && groups[j] === 0) j++;
    if (j - i > bestLength) {
      bestStart = i;
      bestLength = j - i;
    }
    i = j;
  }
  const hex = groups.map((g) => g.toString(16));
  if (bestStart < 0) return hex.join(':');
  return `${hex.slice(0, bestStart).join(':')}::${hex.slice(bestStart + bestLength).join(':')}`;
}

/** Every IPv6 group written out, e.g. 2001:0db8:0000:…; IPv4 is returned as is. */
export function expandAddress(address: Address): string {
  if (address.family === 4) return formatAddress(address);
  return Array.from({ length: 8 }, (_, i) => ((address.value >> BigInt(112 - i * 16)) & BigInt(0xffff)).toString(16).padStart(4, '0')).join(':');
}

/** The address the way reverse DNS and DNS blocklists write it: 192.0.2.1 -> "1.2.0.192", IPv6 by nibble. */
export function reverseLabels(address: Address): string {
  if (address.family === 4) return formatAddress(address).split('.').reverse().join('.');
  return expandAddress(address).replace(/:/g, '').split('').reverse().join('.');
}

export function maskOf(family: Family, prefix: number): bigint {
  const bits = BigInt(BITS[family]);
  const all = (BigInt(1) << bits) - BigInt(1);
  return prefix === 0 ? BigInt(0) : (all << (bits - BigInt(prefix))) & all;
}

export type Cidr = { address: Address; prefix: number };

export function parseCidr(text: string): Cidr | null {
  const [addressText, prefixText, ...rest] = text.trim().split('/');
  if (rest.length) return null;
  const address = parseAddress(addressText);
  if (!address) return null;
  const max = BITS[address.family];
  if (prefixText === undefined) return { address, prefix: max };
  if (!/^\d{1,3}$/.test(prefixText)) return null;
  const prefix = Number(prefixText);
  return prefix > max ? null : { address, prefix };
}

export function cidrContains(cidr: Cidr, address: Address): boolean {
  if (cidr.address.family !== address.family) return false;
  const mask = maskOf(address.family, cidr.prefix);
  return (cidr.address.value & mask) === (address.value & mask);
}

type Range = { cidr: string; label: string };

// Special-purpose blocks (IANA registries).
const SPECIAL: Range[] = [
  { cidr: '0.0.0.0/8', label: 'this-network' },
  { cidr: '10.0.0.0/8', label: 'private' },
  { cidr: '100.64.0.0/10', label: 'cgnat' },
  { cidr: '127.0.0.0/8', label: 'loopback' },
  { cidr: '169.254.0.0/16', label: 'link-local' },
  { cidr: '172.16.0.0/12', label: 'private' },
  { cidr: '192.0.0.0/24', label: 'protocol' },
  { cidr: '192.0.2.0/24', label: 'documentation' },
  { cidr: '192.168.0.0/16', label: 'private' },
  { cidr: '198.18.0.0/15', label: 'benchmark' },
  { cidr: '198.51.100.0/24', label: 'documentation' },
  { cidr: '203.0.113.0/24', label: 'documentation' },
  { cidr: '224.0.0.0/4', label: 'multicast' },
  { cidr: '240.0.0.0/4', label: 'reserved' },
  { cidr: '255.255.255.255/32', label: 'broadcast' },
  { cidr: '::/128', label: 'unspecified' },
  { cidr: '::1/128', label: 'loopback' },
  { cidr: '::ffff:0:0/96', label: 'ipv4-mapped' },
  { cidr: '64:ff9b::/96', label: 'nat64' },
  { cidr: '2001::/32', label: 'teredo' },
  { cidr: '2001:db8::/32', label: 'documentation' },
  { cidr: '2002::/16', label: '6to4' },
  { cidr: 'fc00::/7', label: 'unique-local' },
  { cidr: 'fe80::/10', label: 'link-local' },
  { cidr: 'ff00::/8', label: 'multicast' },
];
// Longest prefix first, so 255.255.255.255/32 wins over 240.0.0.0/4.
const SPECIAL_PARSED = SPECIAL.map((range) => ({ ...range, parsed: parseCidr(range.cidr)! })).sort((a, b) => b.parsed.prefix - a.parsed.prefix);

/** 'global' for ordinary Internet addresses, otherwise the special-purpose block's label. */
export function classify(address: Address): string {
  return SPECIAL_PARSED.find((range) => cidrContains(range.parsed, address))?.label ?? 'global';
}
