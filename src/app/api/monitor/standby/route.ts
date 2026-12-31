import { timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/server/guard';
import { transaction } from '@/lib/server/monitor/store';

// Singapore only receives probe definitions. It cannot read accounts, session data or notification destinations.
export async function POST(req: NextRequest) {
  const key = process.env.MONITOR_STANDBY_KEY;
  const bearer = Buffer.from(req.headers.get('authorization') || '');
  const expected = Buffer.from('Bearer ' + key);
  if (!key || key.length < 48 || bearer.length !== expected.length || !timingSafeEqual(bearer, expected)) return fail('missing', 404);
  if (Number(req.headers.get('content-length') ?? Infinity) > 65536) return fail('size', 413);
  try {
    const rows = await req.json();
    if (
      !Array.isArray(rows) ||
      rows.length > 250 ||
      rows.some(
        (s) =>
          !s ||
          typeof s.id !== 'string' ||
          typeof s.good !== 'boolean' ||
          !Number.isSafeInteger(s.at) ||
          s.at > Date.now() + 60000 ||
          !(s.ms === null || (Number.isInteger(s.ms) && s.ms >= 0 && s.ms <= 300000)),
      )
    )
      return fail('invalid');
    return ok(
      await transaction(async (c) => {
        if (rows.length)
          await c.query(
            `insert into standby_samples(target,at,good,ms)
 select t.id,to_timestamp(s.at/1000.0),s.good,s.ms from jsonb_to_recordset($1::jsonb) as s(id uuid, at bigint, good boolean, ms integer)
 join targets t on t.id=s.id where to_timestamp(s.at/1000.0)>now()-interval '30 days' on conflict do nothing`,
            [JSON.stringify(rows)],
          );
        await c.query('insert into scheduler values(2,now()) on conflict(id) do update set at=now()');
        const primary = (await c.query("select 1 from scheduler where id=1 and at>now()-interval '120 seconds'")).rowCount === 1;
        const jobs = (
          await c.query(
            `select id,host,minutes,checks,json_build_object('timeout',policy->'timeout') policy from targets where not paused and coalesce(checks->>'mode','https')not in ('heartbeat','browser','domain','propagation') order by id`,
          )
        ).rows;
        return { jobs, primary };
      }),
    );
  } catch {
    return fail('unavailable', 503);
  }
}
