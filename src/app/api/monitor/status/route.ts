import type { NextRequest } from 'next/server';
import { fail, ok, rateLimited } from '@/lib/server/guard';
import { db } from '@/lib/server/monitor/store';

export async function GET(req: NextRequest) {
  if (rateLimited(req, { name: 'monitor-public', limit: 120, windowMs: 60000 })) return fail('limit', 429);
  const id = req.nextUrl.searchParams.get('site');
  const ids = [...new Set(id?.split(',') || [])];
  if (!ids.length || ids.length > 25 || ids.some((value) => !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value)))
    return fail('missing', 404);
  try {
    // A separate projection keeps DNS, certificate details, owners and delivery settings private.
    const { rows } = await db().query(
      `select (select status_title from accounts where email=t.email) title,(select status_color from accounts where email=t.email) color,host,minutes,paused,checks->>'mode' mode,
 array(select json_build_object('at',n.at,'body',n.body) from notes n join incidents i on i.id=n.incident where i.target=t.id and shared order by n.at desc limit 30) updates,
 case when latest is not null then json_build_object('at',latest->'at','status',latest->'status','ms',latest->'ms',
 'uncertain',latest->'uncertain','health',latest->'health','regions',latest->'regions') end latest,
 coalesce((select json_agg(d order by d.date) from
 (select date,total,good,round(elapsed::numeric/nullif(responses,0))::int ms from daily
 where target=t.id and date>=(now() at time zone 'UTC')::date-89) d),'[]') days,
 coalesce((select json_agg(e order by e.at desc) from
 (select floor(extract(epoch from at)*1000)::bigint as "at",kind from events
 where target=t.id and kind in ('down','recovered') and at>now()-interval '90 days' order by at desc limit 50) e),'[]') events
 from targets t where publication=any($1::uuid[]) order by array_position($1::uuid[],publication)`,
      [ids],
    );
    return rows.length ? ok(ids.length === 1 ? rows[0] : { sites: rows }) : fail('missing', 404);
  } catch {
    return fail('unavailable', 503);
  }
}
