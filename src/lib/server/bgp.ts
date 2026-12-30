import { cached } from './cache';
import { allAddresses, mustWork } from './dns';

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

export async function announcedPrefix(ip:string) {
  const overview = await stat<PrefixOverview>('prefix-overview', {resource: ip});
  return overview.announced ? overview.resource : null;
}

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
type Neighbours = { neighbour_counts: { left: number; right: number; uncertain: number }; neighbours: { asn: number; type: string; power: number }[] };

const MAX_UPSTREAMS = 8;

export async function routeOfAsn(asn: number) {
  const resource = `AS${asn}`;
  const [overview, announced, neighbours] = await Promise.all([
    stat<AsOverview>('as-overview', { resource }),
    stat<AnnouncedPrefixes>('announced-prefixes', { resource }).catch(() => ({ prefixes: [] })),
    stat<Neighbours>('asn-neighbours', { resource }).catch(() => null),
  ]);
  const prefixes = announced.prefixes.map((p) => p.prefix);
  // Those that carry the most of its routes first.
  const main = (neighbours?.neighbours ?? []).filter((n) => n.type === 'left').sort((a, b) => b.power - a.power).slice(0, MAX_UPSTREAMS);
  const via = await Promise.all(main.map(async (n) => ({ asn: n.asn, holder: await stat<AsOverview>('as-overview', { resource: `AS${n.asn}` }).then((o) => o.holder).catch(() => null) })));
  return {
    asn,
    holder: overview.holder,
    announced: overview.announced,
    v4: prefixes.filter((p) => !p.includes(':')),
    v6: prefixes.filter((p) => p.includes(':')),
    via,
    upstreams: neighbours?.neighbour_counts.left ?? null,
    downstreams: neighbours?.neighbour_counts.right ?? null,
  };
}

/** The network that announces an address. RIPEstat puts the registry's short name first: "CLOUDFLARENET - Cloudflare, Inc.". */
export async function announcedBy(ip: string): Promise<{ asn: { number: number; org: string }; network: string } | null> {
  const { announced, asns, resource } = await stat<PrefixOverview>('prefix-overview', { resource: ip });
  return announced && asns.length ? { asn: { number: asns[0].asn, org: asns[0].holder.replace(/^\S+ - /, '') }, network: resource } : null;
}

/** Who to tell about abuse from an address, as the registries publish it. */
export async function abuseContacts(ip: string): Promise<string[]> {
  const { abuse_contacts: contacts } = await stat<{ abuse_contacts: string[] }>('abuse-contact-finder', { resource: ip });
  // Japan's registry stands in where a provider has published nothing; it does not handle abuse.
  return contacts.filter((address) => address !== 'hostmaster@nic.ad.jp');
}

/** A domain's routing: each of its addresses (up to four). */
export async function routeOfDomain(domain: string) {
  await mustWork(domain);
  const ips = (await allAddresses(domain)).slice(0, 4);
  return { domain, addresses: await Promise.all(ips.map(routeOfIp)) };
}

type Route = Awaited<ReturnType<typeof routeOfIp>>;
export type BgpData = ({ kind: 'asn' } & Awaited<ReturnType<typeof routeOfAsn>>) | { kind: 'ip'; addresses: Route[] } | { kind: 'domain'; domain: string; addresses: Route[] };

/** Check an intended announcement even if the prefix isn't visible in BGP yet. */
export async function validateOrigin(prefix:string,asn:number){
 const result=await stat<RpkiValidation>('rpki-validation',{resource:'AS'+asn,prefix});
 return {asn,rpki:result.status,roas:result.validating_roas??[]};
}

export async function rpki(input:{mode:'ip';ip:string}|{mode:'prefix';prefix:string;asn:number}){
 if(input.mode==='prefix')return {kind:'rpki' as const,ip:null,prefix:input.prefix,origins:[await validateOrigin(input.prefix,input.asn)]};
 const route=await routeOfIp(input.ip);
 return {kind:'rpki' as const,ip:route.ip,prefix:route.prefix,origins:route.origins};
}
export type OriginReport=Awaited<ReturnType<typeof rpki>>;
