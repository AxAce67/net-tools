import { diagnosticRoute } from '@/lib/server/diagnosticRoute';
import { inspectStack } from '@/lib/server/stack';

export const dynamic = 'force-dynamic';

export const GET = diagnosticRoute('stack', ({ query }) => inspectStack(query.domain));
