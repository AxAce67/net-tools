import { diagnosticRoute } from '@/lib/server/diagnosticRoute';
import { checkDomain, checkIp } from '@/lib/server/dnsbl';

export const dynamic = 'force-dynamic';

export const GET = diagnosticRoute('blacklist', async ({ query }) =>
  query.kind === 'ip' ? { kind: 'ip' as const, ip: await checkIp(query.address, query.ip) } : { kind: 'domain' as const, ...(await checkDomain(query.domain)) },
);
