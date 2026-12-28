import { cached, lookupRoute } from '@/lib/server/guard';
import { checkDomain } from '@/lib/server/siteCheck';

export const dynamic = 'force-dynamic';

export const GET = lookupRoute(['domain'], ({ domain }) => cached(`check:${domain}`, 5 * 60_000, () => checkDomain(domain)));
