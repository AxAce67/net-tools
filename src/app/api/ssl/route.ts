import { diagnosticRoute } from '@/lib/server/diagnosticRoute';
import { inspectTls } from '@/lib/server/tls';

export const dynamic = 'force-dynamic';

export const GET = diagnosticRoute('ssl', ({ target }) => inspectTls(target));
