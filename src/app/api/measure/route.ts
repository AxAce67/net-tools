import { fail, lookupRoute } from '@/lib/server/guard';
import { pingFromAll, routeFromAll } from '@/lib/server/measure';

export const dynamic = 'force-dynamic';

export const GET = lookupRoute(['domain', 'ip'], async (query, request) => {
  const params = request.nextUrl.searchParams;
  const host = query.kind === 'ip' ? query.ip : query.domain;
  const data = await (params.get('kind') === 'route' ? routeFromAll : pingFromAll)(host, params.get('family'));
  return data.results.every((r) => r.error === 'blocked_address') ? fail('blocked_address') : data;
});
