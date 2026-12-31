import { actions, operate } from '@/lib/server/monitor/actions';
import { type NextRequest } from 'next/server';
import { randomBytes, randomInt } from 'node:crypto';
import { rateLimited, fail, ok } from '@/lib/server/guard';
import { providers, configured, db, digest, send, dashboard, transaction } from '@/lib/server/monitor/store';
import { destination, seal } from '@/lib/notifications';
import { post } from '@/lib/server/monitor/hooks';
import { domainName } from '@/lib/expiry';
import { validChecks, addressOf, monitorLimit } from '@/lib/monitor';
import { session, identity, issue, cookie } from '@/lib/server/monitor/session';
import { assertPublic } from '@/lib/server/safeNet';

const anonymous = { email: null, targets: [] };
export async function GET(req: NextRequest) {
  if (!configured()) return fail('unavailable', 503);
  if (rateLimited(req, { name: 'monitor-view', limit: 120, windowMs: 60000 })) return fail('limit', 429);
  try {
    const user = await identity(req);
    if (user?.pending) return ok({ ...anonymous, pending: true });
    return ok(
      user
        ? await dashboard(user.email, req.cookies.get(cookie)!.value, req.nextUrl.searchParams.get('workspace') || user.email)
        : { ...anonymous, providers: providers() },
    );
  } catch {
    return fail('unavailable', 503);
  }
}
export async function POST(req: NextRequest) {
  if (!configured()) return fail('unavailable', 503);
  if (req.headers.get('origin') !== process.env.MONITOR_ORIGIN || req.headers.get('content-type') !== 'application/json')
    return fail('origin', 403);
  if (Number(req.headers.get('content-length') ?? Infinity) > 65536) return fail('size', 413);
  if (rateLimited(req, { name: 'monitor', limit: 40, windowMs: 60000 })) return fail('limit', 429);
  const b = await req.json().catch(() => null);
  if (b?.action !== 'import' && Number(req.headers.get('content-length')) > 4096) return fail('size', 413);
  if (!b || typeof b.action !== 'string') return fail('invalid');
  const { action, id } = b;
  const ja = b.locale === 'ja';
  try {
    if (action === 'code' || action === 'login') {
      const email = addressOf(b.email);
      if (!email) return fail('email');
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

      const valid = await transaction(async (c) => {
        const result = await c.query(
          `update codes set tries=tries+1 where email=$1 and tries<5 and issued>now()-interval '10 minutes' returning digest=$2 as valid`,
          [email, digest(email + ':' + b.code)],
        );
        if (!result.rows[0]?.valid) return false;
        await c.query('delete from codes where email=$1', [email]);
        await c.query('insert into accounts(email,locale) values($1,$2) on conflict(email) do update set locale=$2', [
          email,
          ja ? 'ja' : 'en',
        ]);
        return true;
      });
      if (!valid) return fail('code', 401);
      const { token, pending } = await issue(req, email);
      return session(ok(pending ? { ...anonymous, pending } : await dashboard(email, token)), token, pending);
    }
    const user = await identity(req);
    if (!user || (user.pending && action !== 'logout')) return session(fail('expired', 401));
    const email = user.email,
      token = req.cookies.get(cookie)!.value;
    const workspace = typeof b.workspace === 'string' ? b.workspace : email;
    if (workspace !== email && !['ack', 'note'].includes(action)) return fail('role', 403);
    if (['erase', 'mfa', 'forget', 'unlink', 'key', 'invite'].includes(action) && !user.fresh) return fail('fresh', 403);
    if (action === 'logout' || action === 'erase') {
      if (action === 'erase')
        await transaction(async (c) => {
          await c.query('delete from codes where email=$1', [email]);
          await c.query('delete from members where email=$1', [email]);
          await c.query('delete from invitations where email=$1', [email]);
          await c.query("update notes set author='—' where author=$1", [email]);
          await c.query("update incidents set assignee='—' where assignee=$1", [email]);
          await c.query('delete from accounts where email=$1', [email]);
        });
      else await db().query('delete from sessions where digest=$1', [digest(req.cookies.get(cookie)!.value)]);
      return session(ok(anonymous));
    }
    let secret: string | undefined;
    if (action === 'preferences' && typeof b.weekly === 'boolean' && [0, 15, 30, 60].includes(b.escalation)) {
      await db().query(
        "update accounts set weekly=$2,report_due=case when $2 then coalesce(report_due,now()+interval '7 days') end,escalation=$3 where email=$1",
        [email, b.weekly, b.escalation],
      );
    } else if (action === 'profile' && typeof b.name === 'string')
      await db().query('update accounts set name=$2 where email=$1', [email, b.name.trim().slice(0, 50)]);
    else if (action === 'device')
      await db().query('delete from sessions where email=$1 and id=$2 and digest<>$3', [email, id, digest(token)]);
    else if (action === 'unlink') await db().query('delete from identities where email=$1 and provider=$2', [email, b.provider]);
    else if (action === 'mfa' || action === 'forget') {
      const done = await transaction(async (c) => {
        const a = (await c.query('select mfa from accounts where email=$1 for update', [email])).rows[0];
        const count = (await c.query('select id from credentials where email=$1', [email])).rows.length;
        if (action === 'forget') {
          if (a.mfa && count <= 1) return false;
          await c.query('delete from credentials where email=$1 and id=$2', [email, id]);
        } else {
          if (!count || typeof b.value !== 'boolean') return false;
          await c.query('update accounts set mfa=$2 where email=$1', [email, b.value]);
          await c.query('delete from sessions where email=$1 and digest<>$2', [email, digest(token)]);
        }
        return true;
      });
      if (!done) return fail('invalid');
    } else if (action === 'key') {
      if (b.value === true) {
        secret = randomBytes(32).toString('hex');
        const label = String(b.label || 'Default')
          .trim()
          .slice(0, 40);
        if (!label || !['availability', 'summary'].includes(b.scope ?? 'summary')) return fail('invalid');
        const added = await transaction(async (client) => {
          await client.query('select email from accounts where email=$1 for update', [email]);
          return client.query(
            'insert into access_keys(token,email,label,scope) select $1,$2,$3,$4 where (select count(*) from access_keys where email=$2)<10 on conflict do nothing',
            [digest(secret!), email, label, b.scope ?? 'summary'],
          );
        });
        if (!added.rowCount) return fail('invalid');
      } else if (typeof id === 'string') await db().query('delete from access_keys where email=$1 and id=$2', [email, id]);
      else return fail('invalid');
    } else if (action === 'branding') {
      if (typeof b.title !== 'string' || !['green', 'blue', 'purple'].includes(b.color)) return fail('invalid');
      await db().query('update accounts set status_title=$2,status_color=$3 where email=$1', [
        email,
        b.title.trim().slice(0, 60),
        b.color,
      ]);
    } else if (['accept', 'decline', 'leave'].includes(action)) {
      const owner = addressOf(b.owner);
      if (!owner || owner === email) return fail('email');
      if (action === 'leave') await db().query('delete from members where owner=$1 and email=$2', [owner, email]);
      else {
        const result = await transaction(async (c) => {
          const r = await c.query(
            "delete from invitations where owner=$1 and email=$2 and sent>now()-interval '7 days' returning role",
            [owner, email],
          );
          if (!r.rowCount) return false;
          if (action === 'accept')
            await c.query('insert into members values($1,$2,$3) on conflict(owner,email) do update set role=$3', [
              owner,
              email,
              r.rows[0].role,
            ]);
          return true;
        });
        if (!result) return fail('missing', 404);
      }
    } else if (['invite', 'kick', 'cancel', 'role'].includes(action)) {
      const address = addressOf(b.member);
      if (!address || address === email) return fail('email');
      if (action === 'kick' || action === 'cancel') {
        await transaction(async (c) => {
          await c.query('delete from invitations where owner=$1 and email=$2', [email, address]);
          if (action === 'kick') await c.query('delete from members where owner=$1 and email=$2', [email, address]);
        });
      } else if (!['viewer', 'operator'].includes(b.role)) return fail('role');
      else if (action === 'role') {
        if (!user.fresh) return fail('fresh', 403);
        await db().query('update members set role=$3 where owner=$1 and email=$2', [email, address, b.role]);
      } else {
        if (rateLimited(req, { name: 'monitor-invite', limit: 5, windowMs: 600000 })) return fail('limit', 429);
        const inserted = await transaction(async (c) => {
          await c.query('select email from accounts where email=$1 for update', [email]);
          return c.query(
            `insert into invitations(owner,email,role)
 select $1,$2,$3 where not exists(select 1 from members where owner=$1 and email=$2)
 and (select count(*) from invitations where owner=$1 and sent>now()-interval '1 day')<20
 on conflict(owner,email) do update set sent=now(),role=$3 where invitations.sent<now()-interval '10 minutes' returning sent::text`,
            [email, address, b.role],
          );
        });
        if (!inserted.rowCount) return fail('limit', 429);
        const link = process.env.MONITOR_ORIGIN + '/' + (ja ? 'ja' : 'en') + '/monitor';
        const role = b.role === 'operator' ? (ja ? '対応者' : 'operator') : ja ? '閲覧者' : 'viewer';
        try {
          await send(
            address,
            ja ? '監視チームへの招待' : 'Monitor team invitation',
            ja
              ? email +
                  ' さんが監視チームに招待しました（' +
                  role +
                  '）。\n7日以内に、このメールアドレスでログインし、招待を承認してください。\n' +
                  link +
                  '\n心当たりがなければ、このメールを破棄してください。'
              : email +
                  ' invited you to join their monitoring team as ' +
                  role +
                  '. Sign in with this address within 7 days to accept.\n' +
                  link +
                  '\nIgnore unexpected invitations.',
          );
        } catch {
          await db().query('delete from invitations where owner=$1 and email=$2 and sent=$3', [email, address, inserted.rows[0].sent]);
          return fail('mail', 503);
        }
      }
    } else if (action === 'note' || action === 'ack') {
      const done = await transaction(async (c) => {
        const result = await c.query(
          `select i.id,t.publication from incidents i join targets t on i.target=t.id where i.id=$1 and t.email=$2 and ($2=$3 or exists(select 1 from members where owner=$2 and email=$3 and role='operator')) for update of i`,
          [id, workspace, email],
        );
        if (!result.rowCount) return false;
        if (action === 'ack')
          return !!(
            await c.query('update incidents set ack=now(),assignee=$2 where id=$1 and ended is null and ack is null', [id, email])
          ).rowCount;
        if (
          typeof b.body !== 'string' ||
          !b.body.trim() ||
          b.body.length > 800 ||
          (b.shared && (!result.rows[0].publication || workspace !== email))
        )
          return false;
        await c.query('insert into notes(incident,author,body,shared) values($1,$2,$3,$4)', [
          id,
          email,
          b.body.trim(),
          b.shared === true,
        ]);
        return true;
      });
      if (!done) return fail('invalid', 409);
    } else if (action === 'withdraw') {
      const r = await db().query(
        'update notes n set shared=false from incidents i join targets t on t.id=i.target where t.email=$1 and i.id=$2 and n.incident=i.id and n.at=$3',
        [email, id, b.at],
      );
      if (!r.rowCount) return fail('missing', 404);
    } else if (action === 'remind') {
      const queued = await transaction(async (c) => {
        const t = (
          await c.query(
            `select t.id,i.reason,t.notify from incidents i join targets t on t.id=i.target where t.email=$1 and i.id=$2 and i.ended is null and monitor_suppression(t,'reminder') is null and not t.paused and not monitor_muted(muted_from,muted_until,repeat_days,now()) and (notify or exists(select 1 from endpoints where target=t.id)) for update of t,i`,
            [email, id],
          )
        ).rows[0];
        if (!t) return false;
        const event = (
          await c.query(
            `insert into events(target,kind,detail,retry) select $1,'reminder',$2,case when $3 then now() end where not exists(select 1 from events where target=$1 and kind='reminder' and at>now()-interval '15 minutes') returning id`,
            [t.id, t.reason, t.notify],
          )
        ).rows[0];
        if (!event) return false;
        await c.query('insert into deliveries(endpoint,event) select id,$2 from endpoints where target=$1', [t.id, event.id]);
        return true;
      });
      if (!queued) return fail('limit', 429);
    } else if (actions.includes(action)) {
      try {
        if (!(await operate(email, b))) return fail(action === 'recheck' ? 'limit' : 'invalid', action === 'recheck' ? 429 : 400);
      } catch (error) {
        if ((error as { code?: string }).code === '23505') return fail('duplicate', 409);
        throw error;
      }
    } else if (action === 'maintenance') {
      if (
        b.start !== null &&
        (!Number.isFinite(Date.parse(b.start)) || !(Date.parse(b.end) > Date.parse(b.start)) || Date.parse(b.end) <= Date.now())
      )
        return fail('invalid');
      const days = b.start ? (b.days ?? 0) : 0;
      if (![0, 1, 7].includes(days) || (days && Date.parse(b.end) - Date.parse(b.start) >= days * 86400000)) return fail('invalid');
      await db().query('update targets set muted_from=$3,muted_until=$4,repeat_days=$5 where email=$1 and id=$2', [
        email,
        id,
        b.start,
        b.start ? b.end : null,
        days,
      ]);
    } else if (action === 'beat') {
      secret = randomBytes(32).toString('hex');
      if (
        !(
          await db().query(
            "update targets set heartbeat=$3,beat=null,browser_ms=null where email=$1 and id=$2 and checks->>'mode' in ('heartbeat','browser')",
            [email, id, digest(secret)],
          )
        ).rowCount
      )
        return fail('missing', 404);
    } else if (action === 'add') {
      if (b.checks !== undefined && !validChecks(b.checks)) return fail('invalid');

      const host = typeof b.host === 'string' ? domainName(b.host) : null;
      if (!host || ![1, 5, 15, 60].includes(b.minutes)) return fail('host');
      if (rateLimited(req, { name: 'monitor-add', limit: 10, windowMs: 600000 })) return fail('limit', 429);
      try {
        if (!['dns', 'dnssec', 'domain', 'propagation'].includes(b.checks?.mode)) await assertPublic(host);
      } catch {
        return fail('host');
      }
      const added = await transaction(async (c) => {
        await c.query('select email from accounts where email=$1 for update', [email]);
        return c.query(
          'insert into targets(email,host,minutes,notify,checks,label,tags,group_name) select $1,$2,$3,$4,$5,$6,$7,$9 where (select count(*) from targets where email=$1)<$8 on conflict do nothing',
          [
            email,
            host,
            b.minutes,
            b.notify === true,
            b.checks || {},
            String(b.label || '').slice(0, 64),
            String(b.tags || '').slice(0, 100),
            monitorLimit,
            String(b.group || '')
              .trim()
              .slice(0, 40),
          ],
        );
      });
      if (!added.rowCount) return fail('duplicate', 409);
    } else {
      if (typeof id !== 'string' || !/^[-a-f0-9]{36}$/.test(id)) return fail('invalid');
      if (action === 'conditions' && validChecks(b.checks)) {
        const updated = await db().query(
          "update targets set checks=$3,lease=null,due=now() where email=$1 and id=$2 and coalesce(checks->>'mode','https')=$4",
          [email, id, b.checks, b.checks.mode],
        );
        if (!updated.rowCount) return fail('invalid');
      } else if (action === 'redeliver') {
        const updated = await db().query(
          `update deliveries d set retry=now(),attempts=0 from events e,targets t,endpoints p where t.email=$1 and t.id=$2 and e.target=t.id and e.id=$3 and p.target=t.id and p.channel=$4 and d.event=e.id and d.endpoint=p.id and d.sent is null and d.retry is null and e.at>now()-interval '1 day' and not t.paused and not monitor_muted(t.muted_from,t.muted_until,t.repeat_days,now())`,
          [email, id, b.event, b.channel],
        );
        if (!updated.rowCount) return fail('invalid');
      } else if (action === 'rename' && typeof b.label === 'string' && typeof b.tags === 'string') {
        await db().query('update targets set label=$3,tags=$4,group_name=$5 where email=$1 and id=$2', [
          email,
          id,
          b.label.trim().slice(0, 64),
          b.tags.trim().slice(0, 100),
          String(b.group || '')
            .trim()
            .slice(0, 40),
        ]);
      } else if (action === 'publish' && typeof b.value === 'boolean') {
        await db().query(
          'update targets set publication=case when $3 then coalesce(publication,gen_random_uuid()) end where email=$1 and id=$2',
          [email, id, b.value],
        );
      } else if (action === 'channel' || action === 'test') {
        const channel = b.channel;
        if (channel !== 'discord' && channel !== 'webhook') return fail('invalid');
        const { rows } = await db().query(
          'select host,p.destination from targets t left join endpoints p on p.target=t.id and p.channel=$3 where t.email=$1 and t.id=$2',
          [email, id, channel],
        );
        if (!rows.length) return fail('missing', 404);
        if (action === 'test') {
          if (!rows[0].destination) return fail('missing', 404);
          if (rateLimited(req, { name: 'monitor-test', limit: 3, windowMs: 600000 })) return fail('limit', 429);
          try {
            await post(channel, rows[0].destination, id, {
              id: crypto.randomUUID(),
              event: 'test',
              host: rows[0].host,
              time: new Date().toISOString(),
              detail: 'net.aki.sh Monitor',
            });
          } catch {
            return fail('delivery', 422);
          }
        } else if (b.url === null) {
          await db().query('delete from endpoints where target=$1 and channel=$2', [id, channel]);
        } else {
          if (typeof b.url !== 'string') return fail('endpoint');
          let url: URL;
          try {
            url = destination(b.url, channel);
            await assertPublic(url.hostname);
          } catch {
            return fail('endpoint');
          }
          await transaction(async (c) => {
            await c.query('select id from targets where id=$1 for update', [id]);
            await c.query('delete from endpoints where target=$1 and channel=$2', [id, channel]);
            await c.query('insert into endpoints(target,channel,destination) values($1,$2,$3)', [
              id,
              channel,
              seal(url.href, id + ':' + channel, process.env.MONITOR_SECRET!),
            ]);
          });
        }
      } else if (action === 'remove') await db().query('delete from targets where email=$1 and id=$2', [email, id]);
      else if (action === 'pause' && typeof b.value === 'boolean')
        await db().query('update targets set paused=$3,lease=null,due=now() where email=$1 and id=$2', [email, id, b.value]);
      else if (action === 'interval' && [1, 5, 15, 60].includes(b.minutes))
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
    return ok({ ...(await dashboard(email, token, workspace)), secret });
  } catch {
    return fail('unavailable', 503);
  }
}
