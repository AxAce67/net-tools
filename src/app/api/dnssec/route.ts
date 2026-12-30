import type { NextRequest } from 'next/server';
import { prepare } from '@/lib/server/diagnosticInput';
import { fail, rateLimited, respond } from '@/lib/server/guard';
import { dnssec } from '@/lib/server/dnssec';

export function GET(request: NextRequest) {
  if (rateLimited(request, { name: 'dnssec', limit: 12, windowMs: 60000 })) return fail('rate_limited', 429);
  const input = prepare('dns', request.nextUrl.searchParams);
  if ('error' in input || input.query.kind !== 'domain' || input.target.includes('*') || input.target.split('.').length > 8)
    return fail('invalid');
  return respond(() => dnssec(input.target));
}
