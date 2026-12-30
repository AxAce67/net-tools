import { NextResponse, type NextRequest } from 'next/server';
import { randomBytes, randomInt } from 'node:crypto';
import { rateLimited, fail, ok } from '@/lib/server/guard';
import { configured, db, digest, send, dashboard, transaction } from '@/lib/server/monitor/store';
import { domainName } from '@/lib/expiry';
import { assertPublic } from '@/lib/server/safeNet';

const cookie = '__Host-net-monitor';
const anonymous = { email: null, targets: [] };
const ttl = 30 * 86400;
function session(response: NextResponse, value = '') {
  response.cookies.set(cookie, value, { secure: true, httpOnly: true, sameSite: 'lax', path: '/', maxAge: value ? ttl : 0 });
  return response;
}
async function owner(req: NextRequest) {
  const token = req.cookies.get(cookie)?.value;
  if (!token) return null;
  const { rows } = await db().query('select email from sessions where digest=$1 and expires>now()', [digest(token)]);
  return rows[0]?.email as string | undefined;
}
export async function GET(req: NextRequest) {
  if (!configured()) return fail('unavailable', 503);
  if (rateLimited(req, { name: 'monitor-view', limit: 120, windowMs: 60000 })) return fail('limit', 429);
  try {
    const email = await owner(req);
    return ok(email ? await dashboard(email) : anonymous);
  } catch {
    return fail('unavailable', 503);
  }
}
export async function POST(req: NextRequest) {
  if (!configured()) return fail('unavailable', 503);
  if (req.headers.get('origin') !== process.env.MONITOR_ORIGIN || req.headers.get('content-type') !== 'application/json')
    return fail('origin', 403);
  if (Number(req.headers.get('content-length') ?? Infinity) > 2048) return fail('size', 413);
  if (rateLimited(req, { name: 'monitor', limit: 40, windowMs: 60000 })) return fail('limit', 429);
  const b = await req.json().catch(() => null);
  if (!b || typeof b.action !== 'string') return fail('invalid');
  const { action, id } = b;
  const ja = b.locale === 'ja';
  try {
    if (action === 'code' || action === 'login') {
      const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
      if (email.length > 254 || !/^[-a-z0-9._+]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email)) return fail('email');
      if (action === 'code') {
        if (rateLimited(req, { name: 'monitor-mail', limit: 5, windowMs: 600000 })) return fail('limit', 429);
        const code = randomInt(10000000, 100000000).toString();
        const hash = digest(email + ':' + code);
        const result = await db().query(
          `insert into codes(email,digest) select $1,$2 where (select count(*) from codes where issued>now()-interval '1 minute')<60 on conflict(email) do update set digest=$2,issued=now(),tries=0 where codes.issued<now()-interval '1 minute'`,
          [email, hash],
        );
        if (!result.rowCount) return fail('limit', 429);
        try {
          await send(
            email,
            ja ? 'モニターの確認コード' : 'Monitor sign-in code',
            ja
              ? `確認コードは ${code} です。10 分以内に入力してください。\n心当たりがない場合は破棄してください。`
              : `Your code is ${code}. It expires in 10 minutes. Ignore this message if you did not request it.`,
          );
        } catch {
          await db().query('delete from codes where email=$1 and digest=$2', [email, hash]);
          return fail('mail', 503);
        }
        return ok({ sent: true });
      }
      if (typeof b.code !== 'string' || !/^\d{8}$/.test(b.code)) return fail('code');
      const token = randomBytes(32).toString('hex');
      const valid = await transaction(async (c) => {
        const result = await c.query(
          `update codes set tries=tries+1 where email=$1 and tries<5 and issued>now()-interval '10 minutes' returning digest=$2 as valid`,
          [email, digest(email + ':' + b.code)],
        );
        if (!result.rows[0]?.valid) return false;
        await c.query('delete from codes where email=$1', [email]);
        await c.query('insert into accounts values($1,$2) on conflict(email) do update set locale=$2', [email, ja ? 'ja' : 'en']);
        await c.query("insert into sessions values($1,$2,now()+interval '30 days')", [digest(token), email]);
        return true;
      });
      if (!valid) return fail('code', 401);
      return session(ok(await dashboard(email)), token);
    }
    const email = await owner(req);
    if (!email) return session(fail('expired', 401));
    if (action === 'logout' || action === 'erase') {
      if (action === 'erase') await db().query('delete from accounts where email=$1', [email]);
      else await db().query('delete from sessions where digest=$1', [digest(req.cookies.get(cookie)!.value)]);
      return session(ok(anonymous));
    }
    if (action === 'add') {
      const host = typeof b.host === 'string' ? domainName(b.host) : null;
      if (!host || ![5, 15, 60].includes(b.minutes)) return fail('host');
      if (rateLimited(req, { name: 'monitor-add', limit: 10, windowMs: 600000 })) return fail('limit', 429);
      try {
        await assertPublic(host);
      } catch {
        return fail('host');
      }
      const added = await transaction(async (c) => {
        await c.query('select email from accounts where email=$1 for update', [email]);
        return c.query(
          'insert into targets(email,host,minutes,notify) select $1,$2,$3,$4 where (select count(*) from targets where email=$1)<5 on conflict do nothing',
          [email, host, b.minutes, b.notify === true],
        );
      });
      if (!added.rowCount) return fail('duplicate', 409);
    } else {
      if (typeof id !== 'string' || !/^[-a-f0-9]{36}$/.test(id)) return fail('invalid');
      if (action === 'remove') await db().query('delete from targets where email=$1 and id=$2', [email, id]);
      else if (action === 'pause' && typeof b.value === 'boolean')
        await db().query('update targets set paused=$3,lease=null,due=now() where email=$1 and id=$2', [email, id, b.value]);
      else if (action === 'interval' && [5, 15, 60].includes(b.minutes))
        await db().query("update targets set minutes=$3,due=least(due,now()+$3::int*interval '1 minute') where email=$1 and id=$2", [
          email,
          id,
          b.minutes,
        ]);
      else if (action === 'notify' && typeof b.value === 'boolean')
        await transaction(async (c) => {
          await c.query('update targets set notify=$3 where email=$1 and id=$2', [email, id, b.value]);
          if (!b.value)
            await c.query('update events set retry=null where target=$2 and target in (select id from targets where email=$1)', [
              email,
              id,
            ]);
        });
      else return fail('invalid');
    }
    return ok(await dashboard(email));
  } catch {
    return fail('unavailable', 503);
  }
}
