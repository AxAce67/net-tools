import { cached, lookupRoute } from '@/lib/server/guard';
import { checkDomain, checkIp, type BlacklistData } from '@/lib/server/dnsbl';

export const dynamic = 'force-dynamic';

export const GET = lookupRoute(['domain', 'ip'], (query) =>
  cached(`dnsbl:${query.kind === 'ip' ? query.ip : query.domain}`, 5 * 60_000, async (): Promise<BlacklistData> =>
    query.kind === 'ip' ? { kind: 'ip', ip: await checkIp(query.address, query.ip) } : { kind: 'domain', ...(await checkDomain(query.domain)) },
  ),
);
