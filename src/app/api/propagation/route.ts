import { lookupRoute } from '@/lib/server/guard';
import { dnsFromAll } from '@/lib/server/measure';

export const dynamic = 'force-dynamic';

const TYPES = new Set(['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT']);

export const GET = lookupRoute(['domain'], ({ domain }, request) => {
  const type = (request.nextUrl.searchParams.get('type') ?? 'A').toUpperCase();
  return dnsFromAll(domain, TYPES.has(type) ? type : 'A');
});
