import type { NextRequest } from 'next/server';
import { identity, cookie } from '@/lib/server/monitor/session';
import { db, digest, transaction } from '@/lib/server/monitor/store';
import { seal, unseal } from '@/lib/notifications';
import { fail, ok, rateLimited } from '@/lib/server/guard';
import { readHistory } from '@/components/lookup/history';
import { favorites } from '@/components/lookup/finder';

export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== process.env.MONITOR_ORIGIN || req.headers.get('content-type') !== 'application/json')
    return fail('origin', 403);
  if (Number(req.headers.get('content-length') ?? Infinity) > 3200000) return fail('size', 413);
  if (rateLimited(req, { name: 'personal', limit: 20, windowMs: 60000 })) return fail('limit', 429);
  try {
    const user = await identity(req);
    if (!user || user.pending) return fail('expired', 401);
    const { email } = user;
    const key = process.env.MONITOR_SECRET!;
    const b = await req.json();
    if (b.action === 'store') {
      const payload = JSON.stringify({
        favorites: favorites(JSON.stringify(b.favorites)),
        history: readHistory(JSON.stringify(b.history)),
      });
      await db().query(
        'insert into monitor_backup(email,payload) values($1,$2) on conflict(email) do update set payload=$2,at=now()',
        [email, seal(payload, 'backup:' + email, key)],
      );
    } else if (b.action === 'restore') {
      const { rows } = await db().query('select payload from monitor_backup where email=$1', [email]);
      return rows.length ? ok(JSON.parse(unseal(rows[0].payload, 'backup:' + email, key))) : fail('missing', 404);
    } else if (b.action === 'clear') await db().query('delete from monitor_backup where email=$1', [email]);
    else if (['enable', 'disable', 'state'].includes(b.action)) {
      const sub = b.subscription;
      if (typeof sub?.endpoint !== 'string' || sub.endpoint.length > 2000) return fail('invalid');
      const url = new URL(sub.endpoint);
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.port ||
        !['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(url.hostname)
      )
        return fail('invalid');
      const id = digest(sub.endpoint);
      if (b.action === 'state')
        return ok({ enabled: !!(await db().query('select 1 from push_devices where id=$1 and email=$2', [id, email])).rowCount });
      if (b.action === 'disable') await db().query('delete from push_devices where id=$1 and email=$2', [id, email]);
      else {
        if (!/^[\w-]{87}$/.test(sub.keys?.p256dh) || !/^[-\w]{22}$/.test(sub.keys?.auth)) return fail('invalid');
        const payload = seal(
          JSON.stringify({ endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }),
          id,
          key,
        );
        await transaction(async (c) => {
          await c.query('select 1 from accounts where email=$1 for update', [email]);
          await c.query('delete from push_devices where id=$1 and email=$2', [id, email]);
          const inserted = await c.query(
            'insert into push_devices(id,email,subscription,session_digest) select $1,$2,$3,$4 where (select count(*) from push_devices where email=$2)<10 on conflict do nothing',
            [id, email, payload, digest(req.cookies.get(cookie)!.value)],
          );
          if (!inserted.rowCount) throw Error('device');
        });
      }
    } else return fail('invalid');
    return ok({ saved: true });
  } catch {
    return fail('unavailable', 503);
  }
}
