import { cached, lookupRoute } from '@/lib/server/guard';
import { findSubdomains } from '@/lib/server/subdomains';

export const dynamic = 'force-dynamic';

export const GET = lookupRoute(['domain'], ({ domain }) => cached(`subdomains:${domain}`, 60 * 60_000, () => findSubdomains(domain)));
