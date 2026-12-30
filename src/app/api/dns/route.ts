import { diagnosticRoute } from '@/lib/server/diagnosticRoute';
import { checkDns, checkPtr } from '@/lib/server/dnsCheck';

export const dynamic = 'force-dynamic';

export const GET = diagnosticRoute('dns', ({ query }) => query.kind === 'ip' ? checkPtr(query.address) : checkDns(query.domain));
