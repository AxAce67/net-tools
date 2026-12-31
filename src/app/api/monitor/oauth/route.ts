import { NextResponse, type NextRequest } from 'next/server';
import * as oauth from 'oauth4webapi';
import { db, digest, providers } from '@/lib/server/monitor/store';
import { identity, issue, session, cookie } from '@/lib/server/monitor/session';
import { fail, rateLimited } from '@/lib/server/guard';
export async function GET(req: NextRequest) {
  const origin = process.env.MONITOR_ORIGIN;
  if (!origin || rateLimited(req, { name: 'oauth', limit: 20, windowMs: 60000 })) return fail('limit', 429);
  const q = req.nextUrl.searchParams,
    key = '__Host-net-oauth';
  const previous = req.cookies.get(key)?.value?.split('.');
  const provider = q.get('provider') || previous?.[0] || '';
  if (!providers().includes(provider)) return fail('provider');
  const google = provider === 'google',
    prefix = 'MONITOR_' + provider.toUpperCase();
  const as = {
    issuer: google ? 'https://accounts.google.com' : 'https://github.com',
    token_endpoint: google ? 'https://oauth2.googleapis.com/token' : 'https://github.com/login/oauth/access_token',
  };
  const client = { client_id: process.env[prefix + '_ID']! };
  const callback = origin + '/api/monitor/oauth';
  const locale = (q.get('locale') || previous?.[3]) === 'ja' ? 'ja' : 'en';
  const back = origin + '/' + locale + '/monitor';
  try {
    const current = await identity(req);
    const bind = current ? digest(req.cookies.get(cookie)!.value) : 'login';
    if (q.has('provider')) {
      if (current && (!current.fresh || current.pending)) return NextResponse.redirect(back + '?auth=fresh');
      const verifier = oauth.generateRandomCodeVerifier(),
        state = oauth.generateRandomState();
      const u = new URL(google ? 'https://accounts.google.com/o/oauth2/v2/auth' : 'https://github.com/login/oauth/authorize');
      u.search = new URLSearchParams({
        ...client,
        state,
        response_type: 'code',
        redirect_uri: callback,
        scope: google ? 'https://www.googleapis.com/auth/userinfo.profile' : 'read:user',
        code_challenge: await oauth.calculatePKCECodeChallenge(verifier),
        code_challenge_method: 'S256',
      }).toString();
      const r = NextResponse.redirect(u);
      r.cookies.set(key, [provider, state, verifier, locale, bind].join('.'), {
        path: '/',
        secure: true,
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 300,
      });
      return r;
    }
    if (!previous || previous[4] !== bind || (current && (!current.fresh || current.pending))) throw Error();
    const params = oauth.validateAuthResponse(as, client, q, previous[1]);
    const response = await oauth.authorizationCodeGrantRequest(
      as,
      client,
      oauth.ClientSecretPost(process.env[prefix + '_SECRET']!),
      params,
      callback,
      previous[2],
    );
    const tokens = await oauth.processAuthorizationCodeResponse(as, client, response);
    const info = await fetch(google ? 'https://openidconnect.googleapis.com/v1/userinfo' : 'https://api.github.com/user', {
      headers: { Authorization: 'Bearer ' + tokens.access_token, 'User-Agent': 'net.aki.sh' },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (!info.ok) throw Error();
    const profile = await info.json(),
      sub = google ? profile.sub : profile.id;
    if (!sub) throw Error();
    const r = NextResponse.redirect(back);
    r.cookies.set(key, '', { path: '/', secure: true, httpOnly: true, maxAge: 0 });
    if (current) {
      await db().query('insert into identities values($1,$2,$3)', [provider, String(sub), current.email]);
      return r;
    }
    const account = (await db().query('select email from identities where provider=$1 and subject=$2', [provider, String(sub)]))
      .rows[0];
    if (!account) return NextResponse.redirect(back + '?auth=link');
    const { token, pending } = await issue(req, account.email);
    return session(r, token, pending);
  } catch {
    return NextResponse.redirect(back + '?auth=failed');
  }
}
