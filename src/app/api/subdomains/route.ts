import { diagnosticRoute } from '@/lib/server/diagnosticRoute';
import { findSubdomains } from '@/lib/server/subdomains';

export const dynamic = 'force-dynamic';

export const GET = diagnosticRoute('subdomains', ({ query }) => findSubdomains(query.domain));
