import { domainName } from '../../expiry';
import { monitorLimit } from '../../monitor';
import { validPolicy, validateDefinition, type definition } from '../../monitorOps';
import { db, transaction } from './store';

const uuid = (s: unknown) => typeof s === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s);
export const actions = ['recheck', 'policy', 'bulk', 'import', 'shift', 'unshift'];
export async function operate(email: string, b: Record<string, unknown>) {
  const { id, action } = b;
  if (action === 'recheck') {
    if (!uuid(id)) return false;
    return !!(
      await db().query(
        `update targets set due=now(),requested=now(),registration_due=case when checks->>'mode'='domain' then now() else registration_due end
 where email=$1 and id=$2 and not paused and (lease is null or due<=now()) and (requested is null or requested<now()-interval '30 seconds')`,
        [email, id],
      )
    ).rowCount;
  }
  return transaction(async (c) => {
    await c.query('select email from accounts where email=$1 for update', [email]);
    if (action === 'bulk') {
      if (
        !Array.isArray(b.ids) ||
        !b.ids.length ||
        b.ids.length > monitorLimit ||
        !b.ids.every(uuid) ||
        typeof b.operation !== 'string' ||
        !['pause', 'resume', 'group'].includes(b.operation)
      )
        return false;
      const ids = [...new Set(b.ids)];
      if (
        (await c.query('select id from targets where email=$1 and id=any($2::uuid[]) for update', [email, ids])).rowCount !==
        ids.length
      )
        return false;
      if (b.operation === 'group') {
        if (typeof b.group !== 'string' || b.group.length > 40) return false;
        await c.query('update targets set group_name=$3 where email=$1 and id=any($2::uuid[])', [email, ids, b.group.trim()]);
      } else
        await c.query('update targets set paused=$3,lease=null,due=now() where email=$1 and id=any($2::uuid[]) and paused<>$3', [
          email,
          ids,
          b.operation === 'pause',
        ]);
      return true;
    }
    if (action === 'import') {
      const rows = b.rows as ReturnType<typeof definition>[];
      if (!Array.isArray(rows) || !rows.length || rows.length > monitorLimit || !rows.every(validateDefinition)) return false;
      const existing = await c.query('select id from targets where email=$1', [email]);
      if (existing.rows.length + rows.length > monitorLimit) return false;
      // Imports start paused. Probes independently resolve and validate public destinations at execution time.
      for (const r of rows)
        await c.query(
          'insert into targets(email,host,minutes,label,tags,group_name,checks,policy,paused,notify) values($1,$2,$3,$4,$5,$6,$7,$8,true,false)',
          [email, domainName(r.host), r.minutes, r.label, r.tags, r.group_name, r.checks, r.policy],
        );
      return true;
    }
    if (action === 'shift' || action === 'unshift') {
      let result;
      if (action === 'shift') {
        const start = Date.parse(String(b.starts)),
          end = Date.parse(String(b.ends));
        if (!Number.isFinite(start) || !(end > Math.max(start, Date.now())) || end - start > 31 * 86400000) return false;
        result = await c.query(
          `insert into monitor_shifts(owner,member,starts,ends)
 select $1,$2,$3,$4 from members where owner=$1 and email=$2 and role='operator'
 and not exists(select 1 from monitor_shifts where owner=$1 and starts<$4 and ends>$3)
 and (select count(*) from monitor_shifts where owner=$1 and ends>now())<100 returning member`,
          [email, b.member, new Date(start), new Date(end)],
        );
      } else result = await c.query('delete from monitor_shifts where owner=$1 and id=$2 returning member', [email, id]);
      if (!result.rowCount) return false;
      await c.query('insert into monitor_audit(owner,actor,action,subject) values($1,$1,$2,$3)', [
        email,
        action,
        result.rows[0].member,
      ]);
      return true;
    }
    if (action !== 'policy' || !uuid(id) || !validPolicy(b.policy as Parameters<typeof validPolicy>[0])) return false;
    const parent = b.upstream || null;
    if (parent) {
      if (!uuid(parent)) return false;
      const { rows } = await c.query('select id,upstream from targets where email=$1 for update', [email]);
      const graph = new Map(rows.map((r) => [r.id, r.upstream]));
      if (!graph.has(parent)) return false;
      const seen = new Set([id]);
      for (let next = parent; next; next = graph.get(next)) {
        if (seen.has(next)) return false;
        seen.add(next);
      }
    }
    return !!(await c.query('update targets set policy=$3,upstream=$4 where email=$1 and id=$2', [email, id, b.policy, parent]))
      .rowCount;
  });
}
