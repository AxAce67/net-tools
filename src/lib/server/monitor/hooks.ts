import { request } from 'node:https';
import { destination, payload, unseal, type Channel, type Payload } from '../../notifications';
import { pinnedLookup } from '../safeNet';
import { db } from './store';

export async function post(channel: Channel, encrypted: string, target: string, event: Payload) {
  const url = destination(unseal(encrypted, target + ':' + channel, process.env.MONITOR_SECRET!), channel);
  const lookup = await pinnedLookup(url.hostname);
  const body = JSON.stringify(payload(channel, event));
  return new Promise<void>((resolve, reject) => {
    const req = request(
      url,
      {
        lookup,
        agent: false,
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        headers: {
          'User-Agent': 'net.aki.sh Monitor/1',
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
        },
      },
      (res) => {
        const code = res.statusCode ?? 0;
        res.destroy();
        if (code >= 200 && code < 300) resolve();
        else reject(Error('delivery'));
      },
    );
    req.once('error', reject);
    req.end(body);
  });
}

export async function deliverHooks() {
  const { rows } = await db().query(`with due as (
 select d.endpoint,d.event,p.destination,p.channel,t.id target,t.host,e.kind,e.detail,e.at
 from deliveries d join endpoints p on p.id=d.endpoint join events e on e.id=d.event
 join targets t on t.id=p.target and e.target=t.id
 where d.retry<=now() and not t.paused and not monitor_muted(t.muted_from,t.muted_until,t.repeat_days,now()) and e.at>now()-interval '1 day'
 order by d.retry limit 6 for update of d skip locked)
 update deliveries d set attempts=attempts+1,retry=now()+interval '2 minutes'
 from due q where d.endpoint=q.endpoint and d.event=q.event returning q.*`);
  await Promise.all(
    rows.map(async (row) => {
      const { channel, destination, target, endpoint, event, host, kind, detail, at } = row;
      const ok = await post(channel, destination, target, { id: event, event: kind, host, detail, time: at.toISOString() }).then(
        () => true,
        () => false,
      );
      await db().query(
        `update deliveries set sent=case when $3 then now() end,
 retry=case when not $3 and attempts<5 then now()+attempts*interval '5 minutes' end
 where endpoint=$1 and event=$2`,
        [endpoint, event, ok],
      );
    }),
  );
}
