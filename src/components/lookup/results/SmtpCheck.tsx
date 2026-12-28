'use client';

import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { fill } from '@/i18n/text';
import type { SmtpData } from '@/lib/server/smtp';
import { Button } from '../../shadcn/button';
import { Card, Checks, ErrorBox, Footnote, Loading, type Check } from '../../ui';
import { useKept } from '../../useKept';
import { fetchTool } from '../tools';
import { date } from './shared';

type State = { status: 'idle' } | { status: 'loading' } | { status: 'error'; error: string } | { status: 'done'; data: SmtpData };

/** Connects to the domain's mail servers when asked to: is mail encrypted on its way there? */
export default function SmtpCheck({ domain, enforced, t, locale }: { domain: string; /** MTA-STS makes senders insist on a valid certificate. */ enforced: boolean; t: Dictionary['lookup']; locale: Locale }) {
  const s = t.smtp;
  const [state, setState] = useKept<State>(`smtp:${domain}`, { status: 'idle' });

  async function run() {
    setState({ status: 'loading' });
    const result = await fetchTool<SmtpData>('/api/smtp', domain);
    setState(result.ok ? { status: 'done', data: result.data } : { status: 'error', error: result.error });
  }

  if (state.status === 'loading') return <div className="mt-4"><Loading label={s.running} /></div>;
  if (state.status !== 'done') {
    return (
      <div className="mt-4 space-y-3">
        <Button type="button" variant="outline" onClick={run} className="h-11 rounded-full bg-card px-6 shadow-none">
          {s.run}
        </Button>
        {state.status === 'error' && <ErrorBox message={t.errors[state.error] ?? t.errors.lookup_failed} />}
      </div>
    );
  }

  const { servers, total } = state.data;
  const known = servers.filter((server) => server.state !== 'unknown');
  const good = known.filter((server) => server.state === 'encrypted').length;
  const items = servers.map((server): Check => {
    const label = <span className="break-all font-mono text-[13px]">{server.host}</span>;
    if (server.state === 'unknown') return { ok: 'info', label, value: s.unknown, hint: s.unknownHint };
    if (server.state === 'plain') return { ok: null, label, value: s.plain, hint: s.plainHint };
    if (server.state === 'broken_tls') return { ok: false, label, value: s.broken, hint: s.brokenHint };
    const cert = server.certificate!;
    const details = [server.protocol, cert.trusted && fill(s.certificate, { issuer: cert.issuer, date: date(cert.validTo, locale) ?? '' }), server.dane && s.dane].filter(Boolean).join(' / ');
    if (cert.trusted) return { ok: true, label, value: s.encrypted, hint: details };
    // Senders encrypt all the same, unless this domain told them to insist.
    return { ok: enforced ? false : 'info', label, value: s.untrusted, hint: `${t.ssl.errors[cert.error ?? ''] ?? cert.error}${locale === 'ja' ? '。' : '. '}${enforced ? s.untrustedEnforced : s.untrustedHint}` };
  });
  return (
    <div className="my-6">
      <Card title={!known.length ? s.nobody : good === known.length ? s.allGood : fill(s.someGood, { n: good, total: known.length })}>
        <Checks items={items} />
      </Card>
      <Footnote>{total > servers.length ? fill(s.firstOnly, { n: servers.length, total }) : ''}{s.note}</Footnote>
    </div>
  );
}
