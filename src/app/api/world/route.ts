import { cached, fail, lookupRoute, rateLimited } from '@/lib/server/guard';
import { dnsWorld, pingWorld } from '@/lib/server/world';

export const dynamic = 'force-dynamic';

const TYPES = new Set(['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT']);
// The hourly allowance is shared by all visitors: nobody may use it up alone.
const SHARE = { name: 'world', limit: 4, windowMs: 10 * 60_000 };
const KEEP_MS = 5 * 60_000;

export const GET = lookupRoute(['domain', 'ip'], (query, request) => {
  const params = request.nextUrl.searchParams;
  const host = query.kind === 'ip' ? query.ip : query.domain;
  const once = <T>(key: string, load: () => Promise<T>) =>
    cached(`world:${key}`, KEEP_MS, async () => {
      if (rateLimited(request, SHARE)) throw new Error('world_busy');
      return load();
    });
  if (params.get('kind') === 'dns') {
    if (query.kind === 'ip') return Promise.resolve(fail('unsupported'));
    const type = (params.get('type') || 'A').toUpperCase();
    return TYPES.has(type) ? once(`dns:${host}:${type}`, () => dnsWorld(host, type)) : Promise.resolve(fail('invalid'));
  }
  const family = params.get('family');
  const version = query.kind === 'domain' && (family === '4' || family === '6') ? (Number(family) as 4 | 6) : null;
  return once(`ping:${host}:${version ?? ''}`, () => pingWorld(host, version));
});
