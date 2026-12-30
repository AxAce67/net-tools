import { exists } from '@/lib/dnsProof';
import { withTimeout } from './timeout';
import { queryTcp } from './dnsTcp';
import { resolvePublic } from './safeNet';
import { answer, doh, only, txtValue, withoutDot, type ResolverName } from './doh';

export { answer, doh, only, txtValue } from './doh';

export type NameState = 'ok' | 'missing' | 'dnssec_broken' | 'dns_failed';

/** Does the name exist, and can it be looked up at all? */
export async function nameState(name: string): Promise<NameState> {
  const { status } = await doh(name, 'A');
  if (status === 0) return 'ok';
  if (status === 3) return 'missing';
  // Resolvers refuse answers whose signature is wrong; asked not to check, they give them.
  return (await doh(name, 'A', 'cloudflare', true)).status === 0 ? 'dnssec_broken' : 'dns_failed';
}

/** Is there anything at or below `name`? Null when the domain's servers do not let that be seen (see dnsProof.ts). */
export async function nameExists(name: string): Promise<boolean | null> {
  const beside = `_${crypto.randomUUID().slice(0, 8)}${name.slice(name.indexOf('.'))}`;
  const [reply, random] = await Promise.all([doh(name, 'TXT'), doh(beside, 'TXT').catch(() => null)]);
  return exists(reply, random);
}

/** For tools that have nothing to say about a name that does not work. */
export async function mustWork(name: string): Promise<void> {
  const state = await nameState(name);
  if (state !== 'ok') throw new Error(state === 'missing' ? 'unknown_name' : state);
}

/** The A or AAAA addresses of a name. */
export async function addressesOf(name: string, type: 'A' | 'AAAA', resolver?: ResolverName): Promise<string[]> {
  return only(await answer(name, type, resolver), type).map((a) => a.data);
}

/** Every address of a name, IPv4 first. */
export async function allAddresses(name: string): Promise<string[]> {
  return (await Promise.all([addressesOf(name, 'A'), addressesOf(name, 'AAAA')])).flat();
}

/** Host names from NS or CNAME records. */
export async function hostsOf(name: string, type: 'NS' | 'CNAME'): Promise<string[]> {
  return only(await answer(name, type), type).map((a) => withoutDot(a.data).toLowerCase());
}

/** MX records, the preferred server first. A null MX (RFC 7505: "0 .") has an empty host. */
export async function mxOf(name: string): Promise<{ priority: number; host: string }[]> {
  return only(await answer(name, 'MX'), 'MX')
    .map((a) => {
      const [priority, host = ''] = a.data.split(/\s+/);
      return { priority: Number(priority), host: withoutDot(host).toLowerCase() };
    })
    .sort((a, b) => a.priority - b.priority);
}

/** A and AAAA as the domain's own name servers answer them (over TCP). */
export async function authoritative(domain: string, nameServers: string[]): Promise<{ server: string; a: string[]; aaaa: string[]; error?: string }[]> {
  return Promise.all(
    nameServers.slice(0, 4).map(async (server) => {
      try {
        const [ip] = await resolvePublic(server);
        const [a, aaaa] = await withTimeout(
          Promise.all([queryTcp(ip.address, domain, 'A'), queryTcp(ip.address, domain, 'AAAA')]),
          6_000,
        );
        return { server, a: a.sort(), aaaa: aaaa.sort() };
      } catch (error) {
        return { server, a: [], aaaa: [], error: (error as Error).message };
      }
    }),
  );
}

/** The zone that holds `name`: walk up until a SOA answers for that exact name. */
export async function zoneOf(name: string, query = answer): Promise<string> {
  const labels = name.split('.');
  for (let i = 0; i < labels.length - 1; i++) {
    const candidate = labels.slice(i).join('.');
    const soa = await query(candidate, 'SOA');
    if (only(soa, 'SOA').some((a) => a.name === candidate)) return candidate;
  }
  return labels.slice(-2).join('.');
}

export async function txt(name: string): Promise<string[]> {
  const result = await answer(name, 'TXT');
  return only(result, 'TXT').map((a) => txtValue(a.data));
}
