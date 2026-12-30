import { diagnosticRoute } from '@/lib/server/diagnosticRoute';
import { parseAddress } from '@/lib/ip';
import { allAddresses, mustWork } from '@/lib/server/dns';
import { describeMore } from '@/lib/server/lookup';

export const dynamic = 'force-dynamic';

export const GET = diagnosticRoute('ipinfo', async ({ query }) => {
  if (query.kind === 'ip') return { addresses: [await describeMore(query.address)] };
  const { domain } = query;
  await mustWork(domain);
  const ips = (await allAddresses(domain)).slice(0, 6);
  if (!ips.length) throw new Error('not_found');
  return { domain, addresses: await Promise.all(ips.map((ip) => describeMore(parseAddress(ip)!))) };
});
