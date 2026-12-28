import { cached, lookupRoute } from '@/lib/server/guard';
import { checkDns, checkPtr } from '@/lib/server/dnsCheck';

export const dynamic = 'force-dynamic';

export const GET = lookupRoute(['domain', 'ip'], (query) =>
  query.kind === 'ip' ? cached(`dns:ptr:${query.ip}`, 60_000, () => checkPtr(query.address)) : cached(`dns:${query.domain}`, 60_000, () => checkDns(query.domain)),
);
