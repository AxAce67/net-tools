import { cached, lookupRoute } from '@/lib/server/guard';
import { inspectStack } from '@/lib/server/stack';

export const dynamic = 'force-dynamic';

export const GET = lookupRoute(['domain'], ({ domain }) => cached(`stack:${domain}`, 5 * 60_000, () => inspectStack(domain)));
