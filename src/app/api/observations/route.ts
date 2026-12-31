import { db } from '@/lib/server/monitor/store';
import { cached } from '@/lib/server/cache';
import { fail, ok } from '@/lib/server/guard';
export async function GET() {
  try {
    const rows = await cached('public-observations', 30000, async () => {
      const { rows } = await db().query(
        "select measured as at,data from observations where measured>now()-interval '24 hours' order by measured desc limit 288",
      );
      return rows.map(({ at, data }, i) => (i ? { at, links: data.links, services: data.services } : { at, ...data }));
    });
    return ok(rows);
  } catch {
    return fail('unavailable', 503);
  }
}
