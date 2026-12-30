import { diagnosticRoute } from '@/lib/server/diagnosticRoute';
import { checkDomain } from '@/lib/server/siteCheck';

export const dynamic = 'force-dynamic';

export const GET = diagnosticRoute('check', ({ query }) => checkDomain(query.domain));
