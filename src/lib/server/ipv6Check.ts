import { addressesOf, hostsOf, mxOf } from './dns';

// IPv6 readiness from DNS: does the site, its www name, its mail servers and
// its name servers each have an IPv6 address (AAAA)?

const MAX_HOSTS = 6;

function withAaaa(hosts: string[]) {
  return Promise.all(hosts.slice(0, MAX_HOSTS).map(async (host) => ({ host, aaaa: await addressesOf(host, 'AAAA').catch(() => []) })));
}

export async function checkIpv6(domain: string) {
  const [web, www, mx, ns] = await Promise.all([
    addressesOf(domain, 'AAAA'),
    domain.startsWith('www.') ? null : addressesOf(`www.${domain}`, 'AAAA'),
    mxOf(domain).then((records) => withAaaa(records.map((r) => r.host).filter(Boolean))),
    hostsOf(domain, 'NS').then(withAaaa),
  ]);
  return { domain, web, www, mx, ns };
}

export type Ipv6Data = Awaited<ReturnType<typeof checkIpv6>>;
