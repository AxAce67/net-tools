import { diagnosticRoute } from '@/lib/server/diagnosticRoute';
import { checkUrl } from '@/lib/server/httpCheck';

export const dynamic = 'force-dynamic';

export const GET = diagnosticRoute('http', ({ query }) => checkUrl(query.url));
