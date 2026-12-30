import { diagnosticRoute } from '@/lib/server/diagnosticRoute';
import { checkSmtp } from '@/lib/server/smtp';

export const dynamic = 'force-dynamic';

export const GET = diagnosticRoute('smtp', ({ query }) => checkSmtp(query.domain));
