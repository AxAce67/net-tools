import { cached, lookupRoute } from '@/lib/server/guard';
import { checkMail } from '@/lib/server/mail';

export const dynamic = 'force-dynamic';

export const GET = lookupRoute(['domain'], ({ domain }, request) => {
  const param = request.nextUrl.searchParams.get('selector')?.trim().toLowerCase() ?? '';
  const selector = /^[a-z0-9._-]{1,63}$/.test(param) ? param : null;
  return cached(`mail:${domain}:${selector ?? ''}`, 60_000, () => checkMail(domain, selector));
});
