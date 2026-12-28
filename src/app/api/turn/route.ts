import type { NextRequest } from 'next/server';
import { fail, ok, rateLimited, STRICT } from '@/lib/server/guard';

export const dynamic = 'force-dynamic';

// Short-lived TURN credentials (Cloudflare Realtime TURN) for the packet-loss
// test: the browser sends UDP packets through Cloudflare's relay and back to
// itself. Needs CF_TURN_KEY_ID and CF_TURN_KEY_TOKEN; without them the test
// is simply left out.

export async function GET(request: NextRequest) {
  if (rateLimited(request, STRICT)) return fail('rate_limited', 429);
  const id = process.env.CF_TURN_KEY_ID;
  const token = process.env.CF_TURN_KEY_TOKEN;
  if (!id || !token) return fail('not_configured', 503);
  try {
    const ask = (path: string) =>
      fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(id)}/credentials/${path}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: 600 }),
        signal: AbortSignal.timeout(5_000),
      });
    // The newer endpoint returns a list; the older one a single entry.
    let response = await ask('generate-ice-servers');
    if (response.status === 404) response = await ask('generate');
    if (!response.ok) return fail('turn_failed', 502);
    const body = (await response.json()) as { iceServers: RTCIceServerLike | RTCIceServerLike[] };
    const servers = (Array.isArray(body.iceServers) ? body.iceServers : [body.iceServers])
      // Only TURN entries (UDP); STUN would let the browser bypass the relay.
      .map((s) => ({ ...s, urls: (Array.isArray(s.urls) ? s.urls : [s.urls]).filter((u) => u.startsWith('turn:') && !u.includes('transport=tcp')) }))
      .filter((s) => s.urls.length);
    return ok({ iceServers: servers });
  } catch {
    return fail('turn_failed', 502);
  }
}

type RTCIceServerLike = { urls: string | string[]; username?: string; credential?: string };
