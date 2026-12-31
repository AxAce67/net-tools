import type { NextRequest } from 'next/server';
import { identity } from '@/lib/server/monitor/session';
import { db } from '@/lib/server/monitor/store';
import { ok, fail, rateLimited } from '@/lib/server/guard';

export async function GET(req: NextRequest) {
  if (rateLimited(req, { name: 'dns-history', limit: 60, windowMs: 60000 })) return fail('limit', 429);
  const id = req.nextUrl.searchParams.get('id') || '';
  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) return fail('invalid');
  try {
    const user = await identity(req);
    if (!user || user.pending) return fail('expired', 401);
    const { rows } = await db().query(
      `select array(select json_build_object('at',at,'detail',detail) from events
 where target=t.id and kind='dns' and at>=now()-interval '90 days' order by at desc limit 250) as changes
 from targets t where t.id=$1 and (t.email=$2 or exists(select 1 from members m where m.owner=t.email and m.email=$2))`,
      [id, user.email],
    );
    return rows.length ? ok(rows[0].changes) : fail('missing', 404);
  } catch {
    return fail('unavailable', 503);
  }
}
