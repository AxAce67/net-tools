import { lookupRoute } from '@/lib/server/guard';
import { checkSmtp } from '@/lib/server/smtp';

export const dynamic = 'force-dynamic';

export const GET = lookupRoute(['domain'], ({ domain }) => checkSmtp(domain));
