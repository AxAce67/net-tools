import type { NextRequest } from 'next/server';
import { identity } from '@/lib/server/monitor/session';
import { db } from '@/lib/server/monitor/store';
import { ok, fail, rateLimited } from '@/lib/server/guard';

export async function GET(req: NextRequest) {
  if (rateLimited(req, { name: 'monitor-history', limit: 90, windowMs: 60000 })) return fail('limit', 429);
  const params = req.nextUrl.searchParams,
    id = params.get('id') || '',
    hours = Number(params.get('hours'));
  if (!/^[a-f0-9-]{36}$/.test(id) || ![1, 24, 168, 720].includes(hours)) return fail('invalid');
  try {
    const user = await identity(req);
    if (!user || user.pending) return fail('expired', 401);
    // Calculate quantiles on the original samples, independently from display bins.
    const { rows } = await db().query(
      `with allowed as (
 select id from targets t where id=$1 and (email=$2 or exists(select 1 from members m where m.owner=t.email and m.email=$2))
 ), raw as materialized (
 select at,ms,outcome,failure from samples join allowed on target=allowed.id
 where at>=now()-$3::int*interval '1 hour'
 ), bins as (
 select max(at) at,round(avg(ms))::int ms,count(*)::int total,count(*) filter(where outcome=false)::int failed,
 (array_agg(failure order by at desc) filter(where failure is not null))[1] failure
 from raw group by floor(extract(epoch from at)/$4)
 )
 select (select count(ms)::int from raw) count,
 (select percentile_cont(array[0.5,0.95,0.99]) within group(order by ms) from raw) values,
 array(select row_to_json(b) from bins b order by at) points from allowed`,
      [id, user.email, hours, Math.max(60, hours * 15)],
    );
    if (!rows.length) return fail('missing', 404);
    const { count, points, values } = rows[0];
    return ok({ count, points, p50: values[0], p95: values[1], p99: values[2] });
  } catch {
    return fail('unavailable', 503);
  }
}
