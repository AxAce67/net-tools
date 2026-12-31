'use client';
import {askConfirm} from './askConfirm';
import { useState } from 'react';
import type { Dashboard } from '@/lib/monitor';
import { useLocale } from '@/i18n/useLocale';
import Picker from './Picker';
type Props = { data: Dashboard; run: (action: string, params?: Record<string, unknown>) => Promise<boolean> };
const card = 'space-y-4 rounded-3xl bg-card p-5 sm:p-6';
const muted = 'text-sm text-muted-foreground';
const remove = 'min-h-11 text-sm font-medium text-bad';
function title(value: string, ja: boolean) {
  return value === 'viewer' ? (ja ? '閲覧者' : 'Viewer') : ja ? '対応者' : 'Operator';
}
export function Incoming({ data, run }: Props) {
  const ja = useLocale() === 'ja';
  return data.invitations?.map((i) => (
    <section key={i.owner} className={card}>
      <h3 className="font-semibold">{ja ? '監視チームへの招待' : 'Team invitation'}</h3>
      <p>
        {i.owner} · {title(i.role, ja)}
      </p>
      <p className={muted}>
        {ja ? '参加するとチームの監視対象と内部メモを閲覧できます。期限 ' : 'Join to view monitors and internal notes. Expires '}
        {new Date(i.expires).toLocaleString()}
      </p>
      <div className="flex gap-3">
        <button className="primary-action" onClick={() => void run('accept', { owner: i.owner })}>
          {ja ? '参加する' : 'Join'}
        </button>
        <button className="quiet-action" onClick={() => void run('decline', { owner: i.owner })}>
          {ja ? '辞退' : 'Decline'}
        </button>
      </div>
    </section>
  ));
}
export default function MonitorTeam({ data, run }: Props) {
  const ja = useLocale() === 'ja';
  const [role, setRole] = useState('viewer');
  const items = ['viewer', 'operator'].map((value) => ({ value, label: title(value, ja) }));
  return (
    <>
      <section className={card}>
        <h3 className="font-semibold">{ja ? 'メールで招待' : 'Invite by email'}</h3>
        <p className={muted + ' leading-6'}>
          {ja
            ? '招待メールにあなたのメールアドレスが記載されます。招待は7日間有効です。'
            : 'Invitations include your email address. Invitations expire in 7 days.'}
        </p>
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = e.currentTarget;
            const member = String(new FormData(f).get('member')).trim();
            if (!await askConfirm(member + (ja ? ' に招待メールを送信しますか？' : ' — send invitation?'))) return;
            if (await run('invite', { member, role })) f.reset();
          }}
        >
          <input
            className="h-11 min-w-0 flex-1 basis-60 rounded-xl border border-input bg-background px-3"
            aria-label={ja ? '招待先メールアドレス' : 'Email to invite'}
            type="email"
            name="member"
            autoComplete="off"
            required
            maxLength={254}
            placeholder="team@example.com"
          />
          <Picker label={ja ? '権限' : 'Role'} value={role} items={items} onChange={setRole} />
          <button className="primary-action">{ja ? '招待を送信' : 'Send invite'}</button>
        </form>
        <p role="status" className={muted}>
          {role === 'viewer'
            ? ja
              ? '閲覧者はすべての監視対象と内部メモを閲覧できます。'
              : 'Viewers can see all monitors and internal notes.'
            : ja
              ? '対応者はすべての監視対象と内部メモを閲覧し、障害対応の開始とメモの記入ができます。'
              : 'Operators can view all monitors and notes, acknowledge incidents and add notes.'}
        </p>
      </section>
      {!!data.outgoing?.length && (
        <section className={card}>
          <h3 className="font-semibold">{ja ? '承認待ち' : 'Pending'}</h3>
          {data.outgoing.map((m) => (
            <div key={m.email} className="flex flex-wrap items-center justify-between gap-2">
              <div>
                {m.email}
                <p className={muted}>
                  {title(m.role, ja)} · {ja ? '期限 ' : 'Expires '}
                  {new Date(m.expires).toLocaleDateString()}
                </p>
              </div>
              <button className={remove} onClick={() => void run('cancel', { member: m.email })}>
                {ja ? '招待を取り消す' : 'Revoke'}
              </button>
            </div>
          ))}
        </section>
      )}
      <section className={card}>
        <h3 className="font-semibold">
          {ja ? 'メンバー' : 'Members'} · {(data.members?.length || 0) + 1}
        </h3>
        <div className="flex flex-wrap justify-between gap-2">
          <strong className="text-sm">{data.email}</strong>
          <span className={muted}>{ja ? '所有者' : 'Owner'}</span>
        </div>
        {data.members?.map((m) => (
          <div key={m.email} className="flex flex-wrap items-center gap-3">
            <span className="mr-auto">{m.email}</span>
            <Picker label={m.email} value={m.role} items={items} onChange={(role) => void run('role', { member: m.email, role })} />
            <button
              className={remove}
              onClick={async () => {
                if (await askConfirm(m.email + (ja ? ' のアクセスを解除しますか？' : ' — remove access?')))
                  void run('kick', { member: m.email });
              }}
            >
              {ja ? '解除' : 'Remove'}
            </button>
          </div>
        ))}
      </section>
      {!!data.teams?.length && (
        <section className={card}>
          <h3>{ja ? '参加中のチーム' : 'Joined teams'}</h3>
          {data.teams.map((t) => (
            <div key={t.owner} className="flex flex-wrap items-center justify-between">
              {t.owner} · {title(t.role, ja)}
              <button
                className={remove}
                onClick={async () => {
                  if (await askConfirm(t.owner + (ja ? ' のチームから退出しますか？' : ' — leave team?')))
                    void run('leave', { owner: t.owner });
                }}
              >
                {ja ? '退出' : 'Leave'}
              </button>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
