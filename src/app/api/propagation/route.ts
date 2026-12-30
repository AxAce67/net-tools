import { diagnosticRoute } from '@/lib/server/diagnosticRoute';
import { dnsFromAll } from '@/lib/server/measure';

export const dynamic = 'force-dynamic';

export const GET = diagnosticRoute('propagation', ({ query, options },_request,notify) => dnsFromAll(query.domain, options.type ?? 'A',notify));
