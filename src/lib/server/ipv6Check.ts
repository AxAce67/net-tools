import { addressesOf, allAddresses, hostsOf, mustWork, mxOf, zoneOf } from './dns';

// IPv6 readiness from DNS: does the site, its www name, its mail servers and
// its name servers each have an IPv6 address (AAAA)?

const MAX_HOSTS = 6;

function withAaaa(hosts: string[]) {
  return Promise.all(hosts.slice(0, MAX_HOSTS).map(async (host) => {
    const aaaa = await addressesOf(host, 'AAAA').catch(() => null);
    return { host, aaaa: aaaa ?? [], failed: aaaa === null };
  }));
}

/** AAAA of the www name, or null when there is no such name (then it cannot lack IPv6 either). */
async function wwwOf(domain: string): Promise<string[] | null | 'unknown'> {
  if (domain.startsWith('www.')) return null;
  const addresses = await allAddresses(`www.${domain}`).catch(() => null);
  if (!addresses) return 'unknown';
  return addresses.length ? addresses.filter((a) => a.includes(':')) : null;
}

export async function checkIpv6(domain: string) {
  await mustWork(domain);
  const [web, www, mx, ns] = await Promise.all([
    addressesOf(domain, 'AAAA'),
    wwwOf(domain),
    mxOf(domain).then((records) => withAaaa(records.map((r) => r.host).filter(Boolean))),
    zoneOf(domain).then((zone) => hostsOf(zone, 'NS')).then(withAaaa),
  ]);
  return { domain, web, www: www === 'unknown' ? null : www, wwwFailed: www === 'unknown', mx, ns };
}

export type Ipv6Data = Awaited<ReturnType<typeof checkIpv6>>;
