import { type NextRequest } from 'next/server';
import { fail, ok, rateLimited } from '@/lib/server/guard';
import { db, digest } from '@/lib/server/monitor/store';
export async function GET(req: NextRequest) {
  if (rateLimited(req, { name: 'monitor-summary', limit: 60, windowMs: 60000 })) return fail('limit', 429);
  const bearer = req.headers.get('authorization');
  if (!bearer?.startsWith('Bearer ')) return fail('key', 401);
  const { rows } = await db().query(
    `select array(select json_build_object('host',host,'paused',paused,'health',latest->'health','at',latest->'at','ms',latest->'ms') from targets where email=k.email) targets from access_keys k where token=$1`,
    [digest(bearer.slice(7))],
  );
  return rows.length ? ok(rows[0]) : fail('key', 401);
}
