import { cached, fail, lookupRoute } from '@/lib/server/guard';
import { asnRegistration, domainRegistration, ipRegistration, type WhoisData } from '@/lib/server/rdap';

export const dynamic = 'force-dynamic';

export const GET = lookupRoute(['domain', 'ip', 'asn'], async (query) => {
  const key = query.kind === 'domain' ? query.domain : query.kind === 'ip' ? query.ip : `AS${query.asn}`;
  const result = await cached(`whois:${key}`, 10 * 60_000, () =>
    query.kind === 'domain' ? domainRegistration(query.domain) : query.kind === 'ip' ? ipRegistration(query.address, query.ip) : asnRegistration(query.asn),
  );
  return result ? ({ query: key, result } satisfies WhoisData) : fail('not_found', 404);
});
