import type { NextRequest } from 'next/server';
import { routeInput } from '@/lib/trust';
import { fail, rateLimited, respond, STRICT } from '@/lib/server/guard';
import { rpki } from '@/lib/server/bgp';

export function GET(request: NextRequest) {
  if (rateLimited(request, STRICT)) return fail('rate_limited', 429);
  const params = request.nextUrl.searchParams;
  const input = routeInput(params.get('q') ?? '', params.get('asn') ?? '');
  if (!input) return fail('invalid');
  return respond(() => rpki(input));
}
