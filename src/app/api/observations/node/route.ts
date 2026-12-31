import type { NextRequest } from 'next/server';
import { createHash } from 'node:crypto';
import { db } from '@/lib/server/monitor/store';
import { ok, fail, rateLimited } from '@/lib/server/guard';

// Fixed-destination reporters can only replace their own last sample.
export async function POST(req: NextRequest) {
  if (rateLimited(req, { name: 'obs-node', limit: 10, windowMs: 60000 })) return fail('limit', 429);
  const key = req.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!key) return fail('expired', 401);
  if (!/^[1-9]\d{0,2}$/.test(req.headers.get('content-length') ?? '')) return fail('invalid');
  const body = await req.json().catch(() => null);
  if (
    !['tyo', 'ams', 'syd'].includes(body?.region) ||
    !Array.isArray(body.seconds) ||
    body.seconds.length !== 3 ||
    body.seconds.some((v: unknown) => v !== null && !(typeof v === 'number' && v > 0 && v <= 7))
  )
    return fail('invalid');
  try {
    const result = await db().query(
      "update observation_nodes set at=now(),times=$3 where region=$1 and digest=$2 and (at is null or at<now()-interval '2 minutes')",
      [body.region, createHash('sha256').update(key).digest('hex'), JSON.stringify(body.seconds)],
    );
    return result.rowCount ? ok({ saved: true }) : fail('expired', 403);
  } catch {
    return fail('unavailable', 503);
  }
}
