import { NextResponse } from 'next/server';
import { lastSelfCheck } from '@/lib/server/selfCheck';

export const dynamic = 'force-dynamic';

/** The last daily check of the tools: 200, or 503 with what fails (watched by Gatus on jp). */
export function GET() {
  const result = lastSelfCheck();
  return NextResponse.json(result, { status: result.state === 'failing' ? 503 : 200, headers: { 'Cache-Control': 'no-store' } });
}
