import { db } from '@/lib/server/monitor/store';
import { ok, fail } from '@/lib/server/guard';
export async function GET() {
  try {
    const r = await db().query(
      "select 1 from scheduler where id=1 and at>now()-interval '2 minutes' and not exists(select 1 from targets where not paused and due<now()-interval '3 minutes')",
    );
    if (r.rowCount) return ok({ healthy: true });
  } catch {
    /* unavailable */
  }
  return fail('unavailable', 503);
}
