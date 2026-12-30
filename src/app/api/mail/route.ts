import { diagnosticRoute } from '@/lib/server/diagnosticRoute';
import { checkMail } from '@/lib/server/mail';

export const dynamic = 'force-dynamic';

export const GET = diagnosticRoute('mail', ({ query, options }) => checkMail(query.domain, options.selector ?? null));
