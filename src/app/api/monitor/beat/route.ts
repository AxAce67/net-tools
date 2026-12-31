import { type NextRequest } from 'next/server';
import { fail, ok, rateLimited } from '@/lib/server/guard';
import { db, digest } from '@/lib/server/monitor/store';
export async function POST(req: NextRequest) {
  if (rateLimited(req, { name: 'heartbeat', limit: 120, windowMs: 60000 })) return fail('limit', 429);
  const bearer = req.headers.get('authorization');
  if (!bearer?.startsWith('Bearer ')) return fail('key', 401);
  const result = await db().query('update targets set beat=now() where heartbeat=$1 and not paused', [digest(bearer.slice(7))]);
  return result.rowCount ? ok({ received: true }) : fail('key', 401);
}
