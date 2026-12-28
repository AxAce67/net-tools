import type { NextRequest } from 'next/server';
import { parseAddress } from '@/lib/ip';
import { askAgent } from '@/lib/server/agents';
import { fail, rateLimited, respond } from '@/lib/server/guard';
import { describe } from '@/lib/server/lookup';

export const dynamic = 'force-dynamic';

// Which resolvers looked up the test names the visitor's browser just asked
// for (<id>-<n>.leak.net.aki.sh). The name server runs in the us agent.
export async function GET(request: NextRequest) {
  if (rateLimited(request)) return fail('rate_limited', 429);
  const id = request.nextUrl.searchParams.get('id') ?? '';
  if (!/^[a-z0-9]{8,32}$/.test(id)) return fail('invalid');
  return respond(async () => {
    const response = await askAgent('us', `/measure/leak?id=${id}`, 5_000);
    const { resolvers } = (await response.json()) as { resolvers: { ip: string; count: number }[] };
    return {
      resolvers: await Promise.all(
        resolvers.map(async (r) => {
          const address = parseAddress(r.ip);
          return { ...(address ? await describe(address) : { ip: r.ip }), count: r.count };
        }),
      ),
    };
  });
}
