import type { NextRequest } from 'next/server';
import { consume } from '@/lib/server/guard';
import { quota, type Method } from '@/lib/publicApi';
import { GET as ip } from '../../ip/route';
import { GET as ipinfo } from '../../ipinfo/route';
import { GET as dns } from '../../dns/route';
import { GET as dnssec } from '../../dnssec/route';
import { GET as ssl } from '../../ssl/route';
import { GET as http } from '../../http/route';
import { GET as bgp } from '../../bgp/route';
import { GET as whois } from '../../whois/route';
import { GET as rpki } from '../../rpki/route';
const routes = { ip, ipinfo, dns, dnssec, ssl, http, bgp, whois, rpki } satisfies Record<
  Method,
  (r: NextRequest) => Response | Promise<Response>
>;
export async function GET(request: NextRequest, { params }: { params: Promise<{ method: string }> }) {
  const { method } = await params;
  const { limited, remaining } = consume(request, { name: 'v1', limit: quota, windowMs: 60000 });
  const headers = new Headers({
    'Cache-Control': 'no-store',
    'X-RateLimit-Limit': String(quota),
    'X-RateLimit-Remaining': String(remaining),
  });
  const error = (status: number, error: string) => Response.json({ ok: false, error }, { status, headers });
  if (limited) return error(429, 'rate_limited');
  if (!Object.hasOwn(routes, method)) return error(404, 'unknown_method');
  const q = request.nextUrl.searchParams;
  if (
    request.headers.has('x-ip-format') ||
    [...q.keys()].some((k) => method === 'ip' || (k !== 'q' && !(method === 'rpki' && k === 'asn')) || q.getAll(k).length !== 1) ||
    (method !== 'ip' && !q.get('q')?.trim())
  )
    return error(400, 'invalid');
  try {
    const res = await routes[method as Method](request);
    const body = await res.json();
    return res.ok ? Response.json({ ok: true, data: body }, { headers }) : error(res.status, body.error || 'lookup_failed');
  } catch {
    return error(500, 'lookup_failed');
  }
}
