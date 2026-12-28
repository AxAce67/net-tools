import { connect } from 'node:net';
import type { NextRequest } from 'next/server';
import { classify, formatAddress } from '@/lib/ip';
import { clientIp } from '@/lib/server/clientIp';
import { fail, ok, rateLimited, STRICT } from '@/lib/server/guard';

export const dynamic = 'force-dynamic';

// Is a TCP port on the visitor's own address reachable from the Internet?
// Only ever the address the request came from, so it cannot be used to scan
// anyone else. This server has no IPv6 route, so IPv4 only.
export async function GET(request: NextRequest) {
  if (rateLimited(request, STRICT)) return fail('rate_limited', 429);
  const port = Number(request.nextUrl.searchParams.get('port'));
  if (!Number.isInteger(port) || port < 1 || port > 65535) return fail('invalid');
  const { address } = clientIp(request.headers, request.headers.get('host') ?? '');
  if (!address || classify(address) !== 'global') return fail('unknown_address');
  if (address.family !== 4) return fail('ipv6_unsupported');
  const ip = formatAddress(address);

  const began = Date.now();
  const result = await new Promise<'open' | 'closed' | 'filtered'>((resolve) => {
    const socket = connect({ host: ip, port, timeout: 4_000 });
    socket.once('connect', () => {
      socket.destroy();
      resolve('open');
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve('filtered');
    });
    socket.once('error', (error: NodeJS.ErrnoException) => resolve(error.code === 'ECONNREFUSED' ? 'closed' : 'filtered'));
  });
  return ok({ ip, port, result, ms: Date.now() - began });
}
