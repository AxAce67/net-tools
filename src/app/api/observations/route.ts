import { webHistory, type WebSample } from '@/lib/platform';
import { csvHeader, csvRows } from '@/lib/observationCsv';
import type { NextRequest } from 'next/server';
import { db } from '@/lib/server/monitor/store';
import { cached } from '@/lib/server/cache';
import { fail, ok, rateLimited } from '@/lib/server/guard';
import { supplemental } from '@/lib/server/monitor/nodes';
import type { Observation } from '@/lib/server/monitor/observe';
import { summarize } from '@/lib/observationStats';

async function read(days: number, end: Date, limit: number): Promise<(Observation & { slot: string })[]> {
  const { rows } = await db().query(
    "select slot, measured as at,data from observations where measured>now()-$1::int*interval '1 day' and slot<$2 order by slot desc limit $3",
    [days, end, limit],
  );
  return rows.map(({ at, slot, data }) => ({ ...data, at: at.toISOString(), slot: slot.toISOString() }));
}

function download(days: number, format: string) {
  const csv = format === 'csv',
    encoder = new TextEncoder();
  let end = new Date(Date.now() + 300000),
    first = true;
  return new Response(
    new ReadableStream({
      async pull(controller) {
        const rows = await read(days, end, 288);
        const head = first ? (csv ? csvHeader : '[') : csv ? '' : ',';
        const text = csv ? rows.map(csvRows).join('') : JSON.stringify(rows).slice(1, -1);
        controller.enqueue(encoder.encode((rows.length || first ? head : '') + text));
        first = false;
        if (rows.length < 288) {
          if (!csv) controller.enqueue(encoder.encode(']'));
          controller.close();
        } else end = new Date(rows.at(-1)!.slot);
      },
    }),
    {
      headers: {
        'Content-Disposition': 'attachment; filename="observations-' + days + 'd.' + format + '"',
        'Content-Type': csv ? 'text/csv; charset=utf-8' : 'application/json',
        'Cache-Control': 'no-store',
      },
    },
  );
}
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams,
    days = Number(q.get('days') ?? 1),
    format = q.get('format');
  if (![1, 7, 30].includes(days)) return fail('invalid');
  try {
    if (format) {
      if (!['json', 'csv'].includes(format)) return fail('invalid');
      if (rateLimited(req, { name: 'observation-export', limit: 6, windowMs: 60000 })) return fail('limit', 429);
      return download(days, format);
    }
    if (q.get('view') === 'platform') {
      return ok(
        await cached('platform-web-history', 30000, async () => {
          const { rows } = await db().query<{ at: Date; result: WebSample }>(`
          select measured as at, result from observations
          cross join lateral jsonb_array_elements(data->'services') result
          where measured>=(date_trunc('day',now() at time zone 'UTC') at time zone 'UTC') - interval '29 days'
          and result->>'host'='net.aki.sh' order by measured`);
          return webHistory(
            rows.map(({ at, result }) => ({
              at: at.toISOString(),
              state: result.state,
              success: result.success,
              failed: result.failed,
            })),
            Date.now(),
          );
        }),
      );
    }
    if (q.get('view') === 'summary')
      return ok(
        await cached('observation-summary-' + days, 30000, async () => {
          const rows = await read(days, new Date(Date.now() + 300000), days * 288);
          const summary = summarize(rows, days);
          if (summary) summary.latest.nodes = await supplemental();
          return summary;
        }),
      );
    const rows = await cached('public-observations', 30000, async () => {
      const rows = await read(1, new Date(Date.now() + 300000), 288);
      return rows.map((r, i) => (i ? { at: r.at, links: r.links, services: r.services } : r));
    });
    return ok(rows);
  } catch {
    return fail('unavailable', 503);
  }
}
