import { diagnosticRoute } from '@/lib/server/diagnosticRoute';
import { asnRegistration, domainRegistration, ipRegistration } from '@/lib/server/rdap';

export const dynamic = 'force-dynamic';

export const GET = diagnosticRoute('whois', async ({ query, target }) => {
  const result = query.kind === 'domain' ? await domainRegistration(query.domain)
    : query.kind === 'ip' ? await ipRegistration(query.address, query.ip) : await asnRegistration(query.asn);
  if (!result) throw new Error('not_found');
  return { query: target, result };
});
