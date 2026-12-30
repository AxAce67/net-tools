import type { NextRequest } from 'next/server';
import { insights } from '@/lib/server/insights';
import { prepare } from '@/lib/server/diagnosticInput';
import { cached } from '@/lib/server/cache';
import { rateLimited, fail, respond } from '@/lib/server/guard';
import { classify } from '@/lib/ip';

export function GET(request: NextRequest) {
  if (rateLimited(request, { name: 'insights', windowMs: 60000, limit: 20 })) return fail('rate_limited', 429);
  const params = request.nextUrl.searchParams;
  const kind = params.get('kind') as keyof typeof insights;
  if (!Object.hasOwn(insights, kind)) return fail('invalid');
  if (kind === 'clock') return respond(insights.clock);
  const input = prepare('ping', params);
  if ('error' in input) return fail(input.error);
  const { query, target, options } = input;
  if (target.includes('*') || (kind === 'paths' && query.kind !== 'ip') || ((kind === 'dns' || kind === 'regions') && query.kind !== 'domain'))
    return fail('invalid');
  if (query.kind === 'ip' && classify(query.address) !== 'global') return fail('blocked_address');
  const family = kind === 'mtu' ? (options.family ?? '') : '';
  return respond(() =>
    cached<unknown>(JSON.stringify(['insights', kind, target, family]), kind === 'paths' ? 600000 : 30000, () => insights[kind](target, family)),
  );
}
