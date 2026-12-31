import { type NextRequest } from 'next/server';
import { fail, ok, rateLimited } from '@/lib/server/guard';
import { db, digest } from '@/lib/server/monitor/store';
export async function GET(req: NextRequest) {
  if (rateLimited(req, { name: 'monitor-summary', limit: 60, windowMs: 60000 })) return fail('limit', 429);
  const bearer = req.headers.get('authorization');
  if (!bearer?.startsWith('Bearer ')) return fail('key', 401);
  const { rows } = await db().query(
    `with used as (update access_keys set last_used=now(),calls=calls+1 where token=$1 returning email,scope) select array(select case when k.scope='availability' then json_build_object('host',host,'health',latest->'health','paused',paused) else json_build_object('host',host,'paused',paused,'health',latest->'health','at',latest->'at','ms',latest->'ms') end from targets where email=k.email) targets from used k`,
    [digest(bearer.slice(7))],
  );
  return rows.length ? ok(rows[0]) : fail('key', 401);
}
