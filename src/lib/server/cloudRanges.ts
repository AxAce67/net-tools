import { parseAddress, parseCidr } from '@/lib/ip';
import { placeOfRegion, type Cloud, type Spot } from '@/lib/placeHints';

// Which region an address of Amazon, Google Cloud or Oracle Cloud belongs to,
// from the lists those companies publish. They are fetched whole once a day,
// so no address that is looked up here is told to anyone.

type Entry = { cidr: string; region: string | null };

const LISTS: Record<Cloud, { url: string; read: (data: never) => Entry[] }> = {
  aws: {
    url: 'https://ip-ranges.amazonaws.com/ip-ranges.json',
    // A local zone (us-east-1-bos-1) belongs to a region but stands elsewhere.
    read: (d: { prefixes: Aws[]; ipv6_prefixes: Aws[] }) => [...d.prefixes, ...d.ipv6_prefixes].map((p) => ({ cidr: p.ip_prefix ?? p.ipv6_prefix ?? '', region: p.network_border_group === p.region ? p.region : null })),
  },
  gcp: {
    url: 'https://www.gstatic.com/ipranges/cloud.json',
    read: (d: { prefixes: { ipv4Prefix?: string; ipv6Prefix?: string; scope: string }[] }) => d.prefixes.map((p) => ({ cidr: p.ipv4Prefix ?? p.ipv6Prefix ?? '', region: p.scope })),
  },
  oci: {
    url: 'https://docs.oracle.com/en-us/iaas/tools/public_ip_ranges.json',
    read: (d: { regions: { region: string; cidrs: { cidr: string }[] }[] }) => d.regions.flatMap((r) => r.cidrs.map(({ cidr }) => ({ cidr, region: r.region }))),
  },
};
type Aws = { ip_prefix?: string; ipv6_prefix?: string; region: string; network_border_group: string };

/** Per family and prefix length, the first bits of a block → where it is (null: known, but not to be placed). */
type Table = Map<string, { family: 4 | 6; shift: bigint; blocks: Map<bigint, Spot | null> }>;
const shared = globalThis as typeof globalThis & { __netToolsClouds?: Partial<Record<Cloud, Table>> };
const tables = (shared.__netToolsClouds ??= {});

export function buildTable(cloud: Cloud, entries: Entry[]): Table {
  const table: Table = new Map();
  for (const { cidr, region } of entries) {
    const parsed = parseCidr(cidr);
    if (!parsed) continue;
    const { family, value } = parsed.address;
    const key = `${family}/${parsed.prefix}`;
    const shift = BigInt((family === 4 ? 32 : 128) - parsed.prefix);
    const row = table.get(key) ?? { family, shift, blocks: new Map() };
    table.set(key, row);
    row.blocks.set(value >> shift, region ? placeOfRegion(cloud, region) : null);
  }
  return table;
}

export function findIn(table: Table, ip: string): Spot | null {
  const address = parseAddress(ip);
  if (!address) return null;
  let best: { shift: bigint; spot: Spot | null } | null = null;
  for (const { family, shift, blocks } of table.values()) {
    if (family !== address.family || (best && best.shift <= shift)) continue;
    const spot = blocks.get(address.value >> shift);
    if (spot !== undefined) best = { shift, spot };
  }
  return best?.spot ?? null;
}

export function cloudPlace(ip: string): Spot | null {
  for (const table of Object.values(tables)) {
    const spot = findIn(table, ip);
    if (spot) return spot;
  }
  return null;
}

/** The lists that could not be had since the server started. */
export const cloudsMissing = () => (Object.keys(LISTS) as Cloud[]).filter((cloud) => !tables[cloud]);

/** Fetch the lists; one that cannot be had now keeps its last version. */
export async function refreshClouds() {
  await Promise.all(
    (Object.keys(LISTS) as Cloud[]).map(async (cloud) => {
      try {
        const response = await fetch(LISTS[cloud].url, { signal: AbortSignal.timeout(30_000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const table = buildTable(cloud, LISTS[cloud].read((await response.json()) as never));
        if (!table.size) throw new Error('empty list');
        tables[cloud] = table;
      } catch (error) {
        console.error(`${cloud} address list failed: ${(error as Error).message}`);
      }
    }),
  );
}
