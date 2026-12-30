import { diagnosticRoute } from '@/lib/server/diagnosticRoute';
import { rateLimited } from '@/lib/server/guard';
import { dnsWorld, pingWorld } from '@/lib/server/world';

export const dynamic = 'force-dynamic';

const SHARE = { name: 'world', limit: 4, windowMs: 10 * 60_000 };

export const GET = diagnosticRoute('world', ({ target, options }, request) => {
  // Charge the shared allowance only when starting a new measurement.
  if (rateLimited(request, SHARE)) throw new Error('world_busy');
  if (options.kind === 'dns') return dnsWorld(target, options.type ?? 'A');
  const version = options.family === '4' ? 4 : options.family === '6' ? 6 : null;
  return pingWorld(target, version);
});
