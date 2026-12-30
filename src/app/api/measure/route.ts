import type { NextRequest } from 'next/server';
import { diagnosticRoute } from '@/lib/server/diagnosticRoute';
import { pingFromAll, routeFromAll, type PingData, type RouteData } from '@/lib/server/measure';

export const dynamic = 'force-dynamic';

function checked<T extends PingData | RouteData>(data: T): T {
  if (data.results.every((r) => r.error === 'no_address')) throw new Error('no_address');
  if (data.results.every((r) => r.error === 'blocked_address')) throw new Error('blocked_address');
  return data;
}

const ping = diagnosticRoute('ping', ({ target, options },_request,notify) => pingFromAll(target, options.family ?? null,notify).then(checked));
const route = diagnosticRoute('route', ({ target, options },_request,notify) => routeFromAll(target, options.family ?? null,notify).then(checked));

export function GET(request: NextRequest) {
  return request.nextUrl.searchParams.get('kind') === 'route' ? route(request) : ping(request);
}
