import { randomBytes } from 'node:crypto';
import type { NextRequest, NextResponse } from 'next/server';
import { db, digest } from './store';
export const cookie = '__Host-net-monitor';
export function session(response: NextResponse, value = '', pending = false) {
  response.cookies.set(cookie, value, {
    secure: true,
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: value ? (pending ? 300 : 30 * 86400) : 0,
  });
  return response;
}
export async function identity(req: NextRequest) {
  const token = req.cookies.get(cookie)?.value;
  if (!token) return;
  return (
    await db().query(
      "select email,pending,expires>now()+interval '29 days 23 hours 50 minutes' fresh from sessions where digest=$1 and expires>now()",
      [digest(token)],
    )
  ).rows[0] as { email: string; pending: boolean; fresh: boolean } | undefined;
}
export async function issue(req: NextRequest, email: string, second = false, passkey = false) {
  const token = randomBytes(32).toString('hex');
  const { rows } = await db().query(
    `with issued as (insert into sessions(digest,email,expires,device,pending) select $1,email,now()+case when mfa and not $3 then interval '5 minutes' else interval '30 days' end,$4,mfa and not $3 from accounts where email=$2 and not (mfa and $5 and not $3) returning pending,email,device), logged as (insert into login_history(email,device) select email,device from issued where not pending) select pending from issued`,
    [digest(token), email, second, req.headers.get('user-agent')?.slice(0, 160) || '', passkey],
  );
  if (!rows.length) throw Error('second');
  return { token, pending: rows[0].pending as boolean };
}
