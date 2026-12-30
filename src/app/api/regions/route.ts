import { NextResponse, type NextRequest } from 'next/server';
import { regionStatus } from '@/lib/server/agents';
import { fail, rateLimited } from '@/lib/server/guard';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  if (rateLimited(request)) return fail('rate_limited', 429);
  const report = await regionStatus();
  return NextResponse.json(report, { status: report.state === 'ok' ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
