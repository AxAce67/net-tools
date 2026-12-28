import type { NextRequest } from 'next/server';
import { cached, fail, rateLimited, respond } from '@/lib/server/guard';
import { checkUrl, parseTarget } from '@/lib/server/httpCheck';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  if (rateLimited(request)) return fail('rate_limited', 429);
  const url = parseTarget(request.nextUrl.searchParams.get('q'));
  if (!url) return fail('invalid');
  return respond(() => cached(`http:${url}`, 60_000, () => checkUrl(url)), 'connect_failed', new URL(url).hostname);
}
