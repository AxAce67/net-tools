import { NextResponse, type NextRequest } from 'next/server';

// The request headers the browser sent, minus the ones added on the way by
// Cloudflare and Traefik (they describe the proxies, not the visitor) and the
// cookie header.

export const dynamic = 'force-dynamic';

const HIDDEN = /^(cookie|x-real-ip|x-forwarded-.*|cf-.*|cdn-loop|true-client-ip|via)$/i;

export async function GET(request: NextRequest) {
  const headers: [string, string][] = [];
  request.headers.forEach((value, name) => {
    if (!HIDDEN.test(name)) headers.push([name, value]);
  });
  headers.sort(([a], [b]) => a.localeCompare(b));
  return NextResponse.json({ headers }, { headers: { 'Cache-Control': 'no-store' } });
}
