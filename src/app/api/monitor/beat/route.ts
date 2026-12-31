import { type NextRequest } from 'next/server';
import { fail, ok, rateLimited } from '@/lib/server/guard';
import { db, digest } from '@/lib/server/monitor/store';
export async function POST(req: NextRequest) {
  if (rateLimited(req, { name: 'heartbeat', limit: 120, windowMs: 60000 })) return fail('limit', 429);
  const bearer = req.headers.get('authorization');
  if (!bearer?.startsWith('Bearer ')) return fail('key', 401);
  const raw = req.nextUrl.searchParams.get('ms');
  const ms = raw === null ? null : Number(raw);
  if (ms !== null && (!Number.isInteger(ms) || ms < 0 || ms > 120000)) return fail('invalid');
  const result = await db().query(
    "update targets set beat=now(),browser_ms=$2 where heartbeat=$1 and not paused and (checks->>'mode'='heartbeat' or (checks->>'mode'='browser' and $2::int is not null))",
    [digest(bearer.slice(7)), ms],
  );
  return result.rowCount ? ok({ received: true }) : fail('key', 401);
}
