import { diagnosticRoute } from '@/lib/server/diagnosticRoute';
import { checkIpv6 } from '@/lib/server/ipv6Check';

export const dynamic = 'force-dynamic';

export const GET = diagnosticRoute('ipv6', ({ query }) => checkIpv6(query.domain));
