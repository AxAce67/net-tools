import { lookup as lookupHost, reverse } from 'node:dns/promises';
import type { CityResponse } from 'mmdb-lib';
import { classify, formatAddress, maskOf, parseAddress, type Address } from '@/lib/ip';
import { dbs, geoReady } from './geoDatabases';

// What we know about an address: place and provider (from the databases on
// this server, see geoDatabases.ts) and its reverse DNS name.

export type IpInfo = {
  ip: string;
  family: 4 | 6;
  scope: string;
  hostname: string | null;
  /** Does the reverse name lead back to this address? Null without a name, or when that could not be checked. */
  hostnameConfirmed: boolean | null;
  /** The block of addresses that belongs to the same provider, from the AS database. */
  network: string | null;
  country: { code: string; name: Record<string, string> } | null;
  /** Approximate place (city level at best), from GeoLite2 or DB-IP. */
  location: {
    city: string | null;
    region: string | null;
    cityJa: string | null;
    regionJa: string | null;
    lat: number;
    lon: number;
    /** How far off it may be, in km (GeoLite2's estimate; 1000 when only the country is known). */
    radius: number | null;
    /** IANA time zone of the place, when the database has it (GeoLite2 does). */
    timeZone: string | null;
  } | null;
  asn: { number: number; org: string } | null;
};

/**
 * The best record for an address: GeoLite2 when it names a city, else DB-IP
 * when that does, else whichever has a position at all. GeoLite2 often knows
 * only the country and then gives the country's middle, which on a map looks
 * like a precise (and wrong) place.
 */
function cityRecord(ip: string): CityResponse | null {
  const records = [dbs.geolite?.get(ip), dbs.city?.get(ip)];
  const placed = (r: CityResponse | null | undefined) => r?.location?.latitude !== undefined && r.location.longitude !== undefined;
  return records.find((r) => placed(r) && r?.city?.names) ?? records.find(placed) ?? records.find(Boolean) ?? null;
}

export function locate(ip: string): IpInfo['location'] {
  const record = cityRecord(ip);
  const lat = record?.location?.latitude;
  const lon = record?.location?.longitude;
  if (lat === undefined || lon === undefined) return null;
  const city = record?.city?.names;
  const region = record?.subdivisions?.[0]?.names;
  const radius = city ? (record?.location?.accuracy_radius ?? null) : 1000;
  return { city: city?.en ?? null, region: region?.en ?? null, cityJa: city?.ja ?? null, regionJa: region?.ja ?? null, lat, lon, radius, timeZone: record?.location?.time_zone ?? null };
}

const within = <T>(ms: number, promise: Promise<T>): Promise<T | null> => Promise.race([promise.catch(() => null), new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);

async function reverseName(ip: string): Promise<Pick<IpInfo, 'hostname' | 'hostnameConfirmed'>> {
  const hostname = (await within(1_500, reverse(ip)))?.[0] ?? null;
  if (!hostname) return { hostname: null, hostnameConfirmed: null };
  const back = await within(1_000, lookupHost(hostname, { all: true }));
  const same = (other: string) => {
    const address = parseAddress(other);
    return address !== null && formatAddress(address) === ip;
  };
  return { hostname, hostnameConfirmed: back ? back.some((a) => same(a.address)) : null };
}

function networkOf(address: Address): string | null {
  const [record, length] = dbs.asn?.getWithPrefixLength(formatAddress(address)) ?? [null, 0];
  if (!record) return null;
  // IPv4 sits inside the database's IPv6 tree, 96 bits down.
  const prefix = address.family === 4 && length > 32 ? length - 96 : length;
  return `${formatAddress({ family: address.family, value: address.value & maskOf(address.family, prefix) })}/${prefix}`;
}

export async function describe(address: Address): Promise<IpInfo> {
  await geoReady();
  const ip = formatAddress(address);
  const scope = classify(address);
  const country = scope === 'global' ? cityRecord(ip)?.country : undefined;
  const asn = scope === 'global' ? dbs.asn?.get(ip) : undefined;
  return {
    ip,
    family: address.family,
    scope,
    ...(scope === 'global' ? await reverseName(ip) : { hostname: null, hostnameConfirmed: null }),
    network: scope === 'global' ? networkOf(address) : null,
    location: scope === 'global' ? locate(ip) : null,
    country: country?.iso_code ? { code: country.iso_code, name: { en: country.names?.en ?? country.iso_code, ja: country.names?.ja ?? country.names?.en ?? country.iso_code } } : null,
    asn: asn?.autonomous_system_number ? { number: asn.autonomous_system_number, org: asn.autonomous_system_organization ?? '' } : null,
  };
}

export type IpInfoData = { domain?: string; addresses: IpInfo[] };
