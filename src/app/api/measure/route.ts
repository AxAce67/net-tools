import { formatAddress } from '@/lib/ip';
import { clientIp } from '@/lib/server/clientIp';
import { fail, lookupRoute } from '@/lib/server/guard';
import { pingFromAll, routeFromAll } from '@/lib/server/measure';

export const dynamic = 'force-dynamic';

export const GET = lookupRoute(['domain', 'ip'], async (query, request) => {
  const params = request.nextUrl.searchParams;
  const host = query.kind === 'ip' ? query.ip : query.domain;
  const visitor = clientIp(request.headers, request.headers.get('host') ?? '').address;
  const data = await (params.get('kind') === 'route' ? routeFromAll : pingFromAll)(host, params.get('family'), host !== (visitor && formatAddress(visitor)));
  // The shared error handling finds out whether the name exists at all.
  if (data.results.every((r) => r.error === 'no_address')) throw new Error('no_address');
  return data.results.every((r) => r.error === 'blocked_address') ? fail('blocked_address') : data;
});
