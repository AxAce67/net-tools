import { lookupRoute } from '@/lib/server/guard';
import { routeOfAsn, routeOfDomain, routeOfIp, type BgpData } from '@/lib/server/bgp';

export const dynamic = 'force-dynamic';

export const GET = lookupRoute(['domain', 'ip', 'asn'], async (query): Promise<BgpData> => {
  if (query.kind === 'asn') return { kind: 'asn', ...(await routeOfAsn(query.asn)) };
  if (query.kind === 'ip') return { kind: 'ip', addresses: [await routeOfIp(query.ip)] };
  return { kind: 'domain', ...(await routeOfDomain(query.domain)) };
});
