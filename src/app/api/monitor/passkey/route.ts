import { type NextRequest } from 'next/server';
import {
  generateRegistrationOptions,
  generateAuthenticationOptions,
  verifyRegistrationResponse,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import { db, digest } from '@/lib/server/monitor/store';
import { session, identity, issue, cookie } from '@/lib/server/monitor/session';
import { fail, ok, rateLimited } from '@/lib/server/guard';

export async function POST(req: NextRequest) {
  const origin = process.env.MONITOR_ORIGIN;
  if (
    !origin ||
    req.headers.get('origin') !== origin ||
    req.headers.get('content-type') !== 'application/json' ||
    Number(req.headers.get('content-length') ?? Infinity) > 65536
  )
    return fail('origin', 403);
  if (rateLimited(req, { name: 'passkey', limit: 20, windowMs: 60000 })) return fail('limit', 429);
  try {
    const { register, response } = await req.json();
    const user = await identity(req);
    if (register && (!user?.fresh || user.pending)) return fail('fresh', 403);
    const email = user?.email;
    const rpID = new URL(origin).hostname;
    const purpose =
      (register ? 'register' : 'login') + ':' + (email || '') + ':' + (user ? digest(req.cookies.get(cookie)!.value) : '');
    const key = '__Host-monitor-challenge';
    if (!response) {
      const options = register
        ? await generateRegistrationOptions({
            rpID,
            rpName: 'net.aki.sh',
            userName: email!,
            userID: Buffer.from(digest(email!), 'hex'),
            authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
          })
        : await generateAuthenticationOptions({
            rpID,
            userVerification: 'required',
            allowCredentials: user?.pending
              ? (await db().query('select id from credentials where email=$1', [email])).rows
              : undefined,
          });
      const nonce = crypto.randomUUID();
      await db().query('insert into challenges(token,challenge,purpose) values($1,$2,$3)', [
        digest(nonce),
        options.challenge,
        purpose,
      ]);
      const r = ok(options);
      r.cookies.set(key, nonce, { secure: true, httpOnly: true, sameSite: 'strict', path: '/', maxAge: 300 });
      return r;
    }
    const row = (
      await db().query(
        "delete from challenges where token=$1 and purpose=$2 and created>now()-interval '5 minutes' returning challenge",
        [digest(req.cookies.get(key)?.value || ''), purpose],
      )
    ).rows[0];
    if (!row) return fail('expired', 401);
    const opts = {
      expectedOrigin: origin,
      expectedRPID: rpID,
      expectedChallenge: row.challenge,
      requireUserVerification: true,
      response,
    };
    if (register) {
      const v = await verifyRegistrationResponse(opts);
      if (!v.verified) return fail('invalid');
      const c = v.registrationInfo.credential;
      await db().query('insert into credentials(id,email,key,counter) values($1,$2,$3,$4)', [
        c.id,
        email,
        Buffer.from(c.publicKey),
        c.counter,
      ]);
      return ok({ verified: true });
    }
    const c = (await db().query('select * from credentials where id=$1', [response.id])).rows[0];
    if (!c || (user && user.email !== c.email)) return fail('invalid');
    const v = await verifyAuthenticationResponse({ ...opts, credential: { id: c.id, publicKey: c.key, counter: Number(c.counter) } });
    if (!v.verified) return fail('invalid');
    const updated = await db().query('update credentials set counter=$2 where id=$1 and counter=$3', [
      c.id,
      v.authenticationInfo.newCounter,
      c.counter,
    ]);
    if (!updated.rowCount) return fail('invalid');
    if (user?.pending) {
      const consumed = await db().query('delete from sessions where digest=$1 and pending and expires>now()', [
        digest(req.cookies.get(cookie)!.value),
      ]);
      if (!consumed.rowCount) return fail('expired', 401);
    }
    const { token, pending } = await issue(req, c.email, !!user?.pending, true);
    return session(ok({ pending }), token, pending);
  } catch (e) {
    if (e instanceof Error && e.message === 'second') return fail('second', 401);
    return fail('invalid');
  }
}
