import { NextResponse, type NextRequest } from 'next/server';
import { formatAddress } from '@/lib/ip';
import type { MyIp } from '@/lib/myIp';
import { clientIp } from '@/lib/server/clientIp';
import { describe } from '@/lib/server/lookup';

// The visitor's address, as JSON (default) or plain text (?format=text, or a
// command-line client asking for "/"; see src/proxy.ts). The page on
// net.aki.sh also calls this on ipv4. and ipv6. hosts to see which address
// families reach the server, hence the CORS headers.

export const dynamic = 'force-dynamic';

const ALLOWED_ORIGINS = new Set(['https://net.aki.sh', 'http://localhost:3000']);

function cors(request: NextRequest): Record<string, string> {
  const origin = request.headers.get('origin');
  return origin && ALLOWED_ORIGINS.has(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
}

export async function GET(request: NextRequest) {
  const host = (request.headers.get('host') ?? '').toLowerCase();
  const { address, source } = clientIp(request.headers, host);
  const headers = { 'Cache-Control': 'no-store', ...cors(request) };

  if (request.nextUrl.searchParams.get('format') === 'text' || request.headers.get('x-ip-format') === 'text') {
    return new NextResponse(`${address ? formatAddress(address) : 'unknown'}\n`, {
      headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  const family = address?.family ?? (host.startsWith('ipv6.') ? 6 : host.startsWith('ipv4.') ? 4 : null);
  const known = address ? await describe(address) : { ip: null, family };
  return NextResponse.json({ ...known, source, serverTime: Date.now() } satisfies MyIp, { headers });
}
