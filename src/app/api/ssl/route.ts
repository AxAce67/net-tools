import { lookupRoute } from '@/lib/server/guard';
import { inspectTls } from '@/lib/server/tls';

export const dynamic = 'force-dynamic';

export const GET = lookupRoute(['domain', 'ip'], (query) => inspectTls(query.kind === 'ip' ? query.ip : query.domain), 'connect_failed');
