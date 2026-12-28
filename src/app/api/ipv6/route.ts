import { cached, lookupRoute } from '@/lib/server/guard';
import { checkIpv6 } from '@/lib/server/ipv6Check';

export const dynamic = 'force-dynamic';

export const GET = lookupRoute(['domain'], ({ domain }) => cached(`ipv6:${domain}`, 60_000, () => checkIpv6(domain)));
