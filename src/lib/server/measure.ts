import { classify, parseAddress } from '@/lib/ip';
import { askAll } from './agents';
import { dnsFrom, pingFrom, routeFrom } from './globalping';
import { geoReady } from './geoDatabases';
import { locate } from './lookup';

// Ping, route (mtr) and DNS lookups from jp, us and sg at the same time. The
// agents check again that the destination is a public address. Where our own
// server is down, a Globalping probe in the same city stands in (`outside`: may
// the address be told to an outside service? Not when it is the visitor's own).

type Ping = { address: string; sent: number; received: number; times: number[] };
type Hub = { hop: number; host: string | null; loss: number; avg: number; best: number; worst: number };
type Route = { address: string; hubs: Hub[] };
type DnsAnswer = { values: string[]; ttl: number | null };

/** Approximate place of a public address, for the maps; null for private or unknown ones. */
function place(ip: string | null | undefined) {
  const address = ip ? parseAddress(ip) : null;
  return address && classify(address) === 'global' ? locate(ip!) : null;
}

function query(host: string, family: string | null) {
  return new URLSearchParams({ host, ...(family === '4' || family === '6' ? { family } : {}) });
}

export async function pingFromAll(host: string, family: string | null, outside = true) {
  const results = await askAll<Ping>(`/measure/ping?${query(host, family)}`, 20_000, outside ? (region) => pingFrom(region, host, family) : undefined);
  await geoReady();
  return { kind: 'ping' as const, host, results: results.map((r) => ({ ...r, location: place(r.address) })) };
}

export async function routeFromAll(host: string, family: string | null, outside = true) {
  const results = await askAll<Route>(`/measure/route?${query(host, family)}`, 70_000, outside ? (region) => routeFrom(region, host, family) : undefined);
  await geoReady();
  return { kind: 'route' as const, host, results: results.map((r) => ({ ...r, location: place(r.address), hubs: r.hubs?.map((hub) => ({ ...hub, location: place(hub.host) })) })) };
}

/** Each region's own resolver is asked, to see whether a DNS change has reached everywhere. */
export async function dnsFromAll(name: string, type: string) {
  return { name, type, results: await askAll<DnsAnswer>(`/measure/dns?${new URLSearchParams({ name, type })}`, 12_000, (region) => dnsFrom(region, name, type)) };
}

export type PingData = Awaited<ReturnType<typeof pingFromAll>>;
export type RouteData = Awaited<ReturnType<typeof routeFromAll>>;
export type PropagationData = Awaited<ReturnType<typeof dnsFromAll>>;
