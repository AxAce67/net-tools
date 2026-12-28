import { cached } from './guard';
import { allAddresses } from './dns';

// Routing data from RIPEstat (https://stat.ripe.net), which collects BGP
// tables from route collectors around the world: which prefix covers an
// address, which AS announces it, and whether RPKI says that origin is valid.

const STAT = 'https://stat.ripe.net/data';

async function stat<T>(call: string, params: Record<string, string>): Promise<T> {
  const query = new URLSearchParams({ ...params, sourceapp: 'net-aki-sh' });
  return cached(`ripestat:${call}:${query}`, 10 * 60_000, async () => {
    const response = await fetch(`${STAT}/${call}/data.json?${query}`, { signal: AbortSignal.timeout(12_000) });
    if (!response.ok) throw new Error(`ripestat_${response.status}`);
    return ((await response.json()) as { data: T }).data;
  });
}

type PrefixOverview = { resource: string; announced: boolean; asns: { asn: number; holder: string }[]; block?: { resource: string; desc: string } };
type RpkiValidation = { status: string; validating_roas: { origin: string; prefix: string; max_length: number; validity: string }[] };

export async function routeOfIp(ip: string) {
  const overview = await stat<PrefixOverview>('prefix-overview', { resource: ip });
  const origins = await Promise.all(
    overview.asns.map(async (as) => {
      const rpki = overview.announced ? await stat<RpkiValidation>('rpki-validation', { resource: `AS${as.asn}`, prefix: overview.resource }).catch(() => null) : null;
      return { asn: as.asn, holder: as.holder, rpki: rpki?.status ?? null, roas: rpki?.validating_roas ?? [] };
    }),
  );
  return { ip, prefix: overview.announced ? overview.resource : null, announced: overview.announced, block: overview.block?.resource ?? null, blockDescription: overview.block?.desc ?? null, origins };
}

type AsOverview = { holder: string; announced: boolean; block?: { resource: string; desc: string } };
type AnnouncedPrefixes = { prefixes: { prefix: string }[] };
type Neighbours = { neighbour_counts: { left: number; right: number; uncertain: number } };

export async function routeOfAsn(asn: number) {
  const resource = `AS${asn}`;
  const [overview, announced, neighbours] = await Promise.all([
    stat<AsOverview>('as-overview', { resource }),
    stat<AnnouncedPrefixes>('announced-prefixes', { resource }).catch(() => ({ prefixes: [] })),
    stat<Neighbours>('asn-neighbours', { resource }).catch(() => null),
  ]);
  const prefixes = announced.prefixes.map((p) => p.prefix);
  return {
    asn,
    holder: overview.holder,
    announced: overview.announced,
    v4: prefixes.filter((p) => !p.includes(':')),
    v6: prefixes.filter((p) => p.includes(':')),
    upstreams: neighbours?.neighbour_counts.left ?? null,
    downstreams: neighbours?.neighbour_counts.right ?? null,
  };
}

/** A domain's routing: each of its addresses (up to four). */
export async function routeOfDomain(domain: string) {
  const ips = (await allAddresses(domain)).slice(0, 4);
  return { domain, addresses: await Promise.all(ips.map(routeOfIp)) };
}

type Route = Awaited<ReturnType<typeof routeOfIp>>;
export type BgpData = ({ kind: 'asn' } & Awaited<ReturnType<typeof routeOfAsn>>) | { kind: 'ip'; addresses: Route[] } | { kind: 'domain'; domain: string; addresses: Route[] };
