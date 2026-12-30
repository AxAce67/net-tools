import { lookup as lookupHost, reverse } from 'node:dns/promises';
import type { CityResponse } from 'mmdb-lib';
import { choosePlace, type Candidate } from '@/lib/choosePlace';
import { classify, formatAddress, maskOf, parseAddress, type Address } from '@/lib/ip';
import { networkKind, type NetworkKind } from '@/lib/networkKind';
import { placeFromNames } from '@/lib/placeHints';
import { abuseContacts, announcedBy } from './bgp';
import { cloudPlace } from './cloudRanges';
import { dbs, geoReady } from './geoDatabases';
import { cached } from './cache';

// What we know about an address: place and provider (from the databases on
// this server, see geoDatabases.ts) and its reverse DNS name.

export type IpInfo = {
  ip: string;
  family: 4 | 6;
  scope: string;
  hostname: string | null;
  /** Does the reverse name lead back to this address? Null without a name, or when that could not be checked. */
  hostnameConfirmed: boolean | null;
  /** The question about the name got no answer, so there may well be one. */
  hostnameFailed: boolean;
  /** The block of addresses that belongs to the same provider, from the AS database. */
  network: string | null;
  country: { code: string; name: Record<string, string> } | null;
  /** Approximate place (city level at best), see choosePlace.ts. */
  location: {
    city: string | null;
    region: string | null;
    cityJa: string | null;
    regionJa: string | null;
    lat: number;
    lon: number;
    /** How far off it may be, in km: 8 of 10 test addresses were closer (1000 when only the country is known). */
    radius: number;
    /** False when the city is only a guess: name the country, and the city as a possibility. */
    sure: boolean;
    /** Set when the databases name different countries, so that even the country is a guess. */
    otherCountry: { code: string; name: Record<string, string> } | null;
    /** IANA time zone of the place, when the database has it (GeoLite2 does). */
    timeZone: string | null;
  } | null;
  asn: { number: number; org: string } | null;
};

function candidate(record: CityResponse | null | undefined): Candidate | null {
  const { latitude: lat, longitude: lon, accuracy_radius, time_zone } = record?.location ?? {};
  if (lat === undefined || lon === undefined) return null;
  const city = record?.city?.names;
  const region = record?.subdivisions?.[0]?.names;
  return { city: city?.en ?? null, cityJa: city?.ja ?? null, region: region?.en ?? null, regionJa: region?.ja ?? null, country: record?.country?.iso_code ?? null, lat, lon, radius: accuracy_radius ?? null, timeZone: time_zone ?? null };
}

/** Place and country of a public address. Its reverse names, when the caller has them, can say more than the databases. */
export function locate(ip: string, hostnames: string[] = []): Pick<IpInfo, 'location' | 'country'> {
  const records = [dbs.geolite?.get(ip), dbs.city?.get(ip)];
  const chosen = choosePlace(candidate(records[0]), candidate(records[1]), placeFromNames(hostnames) ?? cloudPlace(ip));
  const nation = (code: string | null | undefined): IpInfo['country'] => {
    if (!code) return null;
    // The databases' Japanese names are formal and partly outdated (グルジア共和国, ネパール王国).
    const ja = new Intl.DisplayNames(['ja'], { type: 'region', style: 'short' }).of(code) ?? code;
    const en = records.find((r) => r?.country?.iso_code === code)?.country?.names?.en ?? new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code;
    return { code, name: { en, ja } };
  };
  const country = nation(chosen?.country ?? records.find((r) => r?.country)?.country?.iso_code);
  if (!chosen) return { location: null, country };
  const { city, cityJa, region, regionJa, lat, lon, radius, timeZone, sure } = chosen;
  const otherCountry = nation(chosen.otherCountry);
  return { location: { city, cityJa, region, regionJa, lat, lon, radius, timeZone, sure, otherCountry }, country };
}

const within = <T>(ms: number, promise: Promise<T>): Promise<T | null> => Promise.race([promise.catch(() => null), new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);

type ReverseName = Pick<IpInfo, 'hostname' | 'hostnameConfirmed' | 'hostnameFailed'>;

async function reverseName(address: Address): Promise<{ name: ReverseName; names: string[] }> {
  const ip = formatAddress(address);
  const names = await within(
    1_500,
    reverse(ip).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOTFOUND' || error.code === 'ENODATA') return [];
      throw error;
    }),
  );
  const hostname = names?.[0] ?? null;
  if (!names || !hostname) return { name: { hostname: null, hostnameConfirmed: null, hostnameFailed: names === null }, names: [] };
  const back = await within(1_000, lookupHost(hostname, { all: true }));
  const same = (other: string) => {
    const address = parseAddress(other);
    return address !== null && formatAddress(address) === ip;
  };
  return { name: { hostname, hostnameConfirmed: back ? back.some((a) => same(a.address)) : null, hostnameFailed: false }, names };
}

function networkOf(address: Address): string | null {
  const [record, length] = dbs.asn?.getWithPrefixLength(formatAddress(address)) ?? [null, 0];
  if (!record) return null;
  // IPv4 sits inside the database's IPv6 tree, 96 bits down.
  const prefix = address.family === 4 && length > 32 ? length - 96 : length;
  return `${formatAddress({ family: address.family, value: address.value & maskOf(address.family, prefix) })}/${prefix}`;
}

/** How a network describes itself in PeeringDB ("Content", "Cable/DSL/ISP" …), if it is there. */
function peeringDbType(asn: number): Promise<string | null> {
  return cached(`peeringdb:${asn}`, 24 * 3600_000, async () => {
    const response = await fetch(`https://www.peeringdb.com/api/net?asn=${asn}&fields=info_type`, { signal: AbortSignal.timeout(4_000) });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`peeringdb_${response.status}`);
    return ((await response.json()) as { data: { info_type?: string }[] }).data[0]?.info_type || null;
  });
}

export async function describe(address: Address): Promise<IpInfo> {
  await geoReady();
  const ip = formatAddress(address);
  const scope = classify(address);
  const asn = scope === 'global' ? dbs.asn?.get(ip) : undefined;
  const { name, names } = scope === 'global' ? await reverseName(address) : { name: { hostname: null, hostnameConfirmed: null, hostnameFailed: false }, names: [] };
  return {
    ip,
    family: address.family,
    scope,
    ...name,
    network: scope === 'global' ? networkOf(address) : null,
    ...(scope === 'global' ? locate(ip, names) : { location: null, country: null }),
    asn: asn?.autonomous_system_number ? { number: asn.autonomous_system_number, org: asn.autonomous_system_organization ?? '' } : null,
  };
}

/** describe(), and for the blocks missing from the AS database (some of Cloudflare's IPv6) the network that announces the address now. */
export async function describeLookedUp(address: Address): Promise<IpInfo> {
  const info = await describe(address);
  if (info.asn || info.scope !== 'global') return info;
  return { ...info, ...(await announcedBy(info.ip).catch(() => null)) };
}

/** What the IP tool adds: these ask outside services, so they are never done for a visitor's own address on the first page. */
export type IpDetails = IpInfo & { kind: NetworkKind | null; abuse: string[] };

export async function describeMore(address: Address): Promise<IpDetails> {
  const info = await describeLookedUp(address);
  const { asn } = info;
  const [type, abuse] = await Promise.all([asn ? peeringDbType(asn.number).catch(() => null) : null, info.scope === 'global' ? abuseContacts(info.ip).catch(() => []) : []]);
  return { ...info, kind: asn ? networkKind(asn.org, type) : null, abuse };
}

export type IpInfoData = { domain?: string; addresses: IpDetails[] };
