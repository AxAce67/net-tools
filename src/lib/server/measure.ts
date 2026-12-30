import {average} from '../routeMap';
import type { Progress } from '../progress';
import { classify, parseAddress } from '@/lib/ip';
import { dnsReply, pingReply, routeReply } from './agentClient';
import { askAll } from './agents';
import { dbs, geoReady } from './geoDatabases';
import { locate, type IpInfo } from './lookup';

// Ping, route (mtr) and DNS lookups from jp, us and sg at the same time. The
// agents check again that the destination is a public address.

/** Approximate place of a public address, for the maps; null for private or unknown ones. */
function place(ip: string | null | undefined): IpInfo['location'] {
  const address = ip ? parseAddress(ip) : null;
  return address && classify(address) === 'global' ? locate(ip!).location : null;
}

function provider(host: string | null) {
  const addr = host && parseAddress(host);
  const asn = addr && classify(addr) === 'global' ? dbs.asn?.get(host!) : null;
  return asn?.autonomous_system_number
    ? { number: asn.autonomous_system_number, org: asn.autonomous_system_organization ?? '' }
    : null;
}

function query(host: string, family: string | null) {
  return new URLSearchParams({ host, ...(family === '4' || family === '6' ? { family } : {}) });
}

export async function pingFromAll(host: string, family: string | null, notify?: (info: Progress) => void) {
  const results = await askAll(`/measure/ping?${query(host, family)}`, 20_000, pingReply, ({ region, error, times, lossPct }) =>
    notify?.({ region, error, meanMs:average(times), lossPct }),
  );
  await geoReady();
  return { kind: 'ping' as const, host, results: results.map((r) => ({ ...r, location: place(r.address) })) };
}

export async function routeFromAll(host: string, family: string | null, notify?: (info: Progress) => void) {
  const results = await askAll(`/measure/route?${query(host, family)}`, 70_000, routeReply, ({ region, error, hubs }) =>
    notify?.({ region, error, hops: hubs?.length }),
  );
  await geoReady();
  return {
    kind: 'route' as const,
    host,
    results: results.map((r) => ({
      ...r,
      location: place(r.address),
      hubs: r.hubs?.map((hub) => ({ ...hub, asn: provider(hub.host), location: place(hub.host) })),
    })),
  };
}

/** Each region's own resolver is asked, to see whether a DNS change has reached everywhere. */
export async function dnsFromAll(name: string, type: string, notify?: (info: Progress) => void) {
  return {
    name,
    type,
    results: await askAll(
      `/measure/dns?${new URLSearchParams({ name, type })}`,
      12_000,
      dnsReply(name, type),
      ({ region, error, values, rcode }) => notify?.({ region, error, values: values?.slice(0, 2), rcode }),
    ),
  };
}

export type PingData = Awaited<ReturnType<typeof pingFromAll>>;
export type RouteData = Awaited<ReturnType<typeof routeFromAll>>;
export type PropagationData = Awaited<ReturnType<typeof dnsFromAll>>;
