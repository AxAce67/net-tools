import { diagnosticRoute } from '@/lib/server/diagnosticRoute';
import { routeOfAsn, routeOfDomain, routeOfIp } from '@/lib/server/bgp';

export const dynamic = 'force-dynamic';

export const GET = diagnosticRoute('bgp', async ({ query }) => {
  if (query.kind === 'asn') return { kind: 'asn' as const, ...(await routeOfAsn(query.asn)) };
  if (query.kind === 'ip') return { kind: 'ip' as const, addresses: [await routeOfIp(query.ip)] };
  return { kind: 'domain' as const, ...(await routeOfDomain(query.domain)) };
});
