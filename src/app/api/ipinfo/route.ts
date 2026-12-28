import { parseAddress } from '@/lib/ip';
import { cached, fail, lookupRoute } from '@/lib/server/guard';
import { allAddresses } from '@/lib/server/dns';
import { describe, type IpInfoData } from '@/lib/server/lookup';

export const dynamic = 'force-dynamic';

// Country, provider and reverse name of any IP (or of a domain's addresses),
// from the same local databases as "your connection".
export const GET = lookupRoute(['ip', 'domain'], async (query) => {
  if (query.kind === 'ip') return { addresses: [await describe(query.address)] } satisfies IpInfoData;
  const { domain } = query;
  const data = await cached(`ipinfo:${domain}`, 60_000, async (): Promise<IpInfoData> => {
    const ips = (await allAddresses(domain)).slice(0, 6);
    return { domain, addresses: await Promise.all(ips.map((ip) => describe(parseAddress(ip)!))) };
  });
  return data.addresses.length ? data : fail('not_found', 404);
});
