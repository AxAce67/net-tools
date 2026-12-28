'use client';

import type { Locale } from '@/i18n/locales';
import { withNote } from '@/i18n/text';
import type { SslData } from '@/lib/server/tls';
import { Progress } from '../../shadcn/progress';
import { Card, Checks, Hero, More, Row, Table, type Tone } from '../../ui';
import FilterList from './FilterList';
import { date, Mono, ToolLink, type ResultProps } from './shared';

const VERSION_LABEL: Record<string, string> = { 'TLSv1.3': 'TLS 1.3', 'TLSv1.2': 'TLS 1.2', 'TLSv1.1': 'TLS 1.1', TLSv1: 'TLS 1.0' };

const BAR: Record<Tone, string> = { good: 'bg-good/20 *:bg-good', warn: 'bg-warn/20 *:bg-warn', bad: 'bg-bad/20 *:bg-bad', neutral: '' };

/** How much of the certificate's life is over, between its two dates. */
function Lifetime({ from, to, tone, label, locale }: { from: string; to: string; tone: Tone; label: string; locale: Locale }) {
  const [start, end] = [new Date(from).getTime(), new Date(to).getTime()];
  const used = Math.min(100, Math.max(0, ((Date.now() - start) / (end - start)) * 100));
  return (
    <div className="mt-6 text-foreground">
      <Progress value={used} aria-label={label} className={BAR[tone]} />
      <div className="mt-2 flex justify-between text-xs">
        <span>{date(from, locale)}</span>
        <span>{date(to, locale)}</span>
      </div>
    </div>
  );
}

export function SslResult({ data, t, common, locale }: ResultProps<SslData>) {
  const s = t.ssl;
  const leaf = data.chain.at(0);
  const validity = data.authorized ? s.valid : withNote(locale, s.invalid, data.authorizationError);
  const weak = data.versions.TLSv1 || data.versions['TLSv1.1'];
  const expiryTone: Tone = !leaf ? 'bad' : leaf.daysLeft > 14 ? 'good' : leaf.daysLeft >= 0 ? 'warn' : 'bad';
  const checked = leaf?.organization ? withNote(locale, leaf.organization, leaf.country) : s.domainOnly;
  return (
    <>
      <Hero
        tone={!data.authorized ? 'bad' : expiryTone}
        extra={leaf && <Lifetime from={leaf.validFrom} to={leaf.validTo} tone={!data.authorized ? 'bad' : expiryTone} label={s.validity} locale={locale} />}
        unit={leaf ? (leaf.daysLeft >= 0 ? s.daysLeft : s.daysAgo) : undefined} note={data.authorized ? undefined : validity}
      >
        {leaf ? Math.abs(leaf.daysLeft) : '—'}
      </Hero>
      <Checks
        items={[
          { ok: data.authorized, label: s.status, value: validity },
          { ok: weak ? null : true, label: s.versions, value: weak ? s.weak : s.modernOnly },
          { label: s.issuer, value: data.chain.length > 1 ? data.chain.slice(1).map((cert) => cert.subject).join(' / ') : (leaf?.issuer ?? '—') },
          { label: s.checked, value: checked },
        ]}
      />
      <More label={[s.certDetails, s.versions, s.chain, s.san].join(common.sep)}>
        <Card title={s.certDetails}>
          <Row label={t.cols.host} mono>{data.host}</Row>
          <Row label={s.address} mono>{data.address ? <ToolLink tool="ipinfo" q={data.address} /> : '—'}</Row>
          <Row label={s.protocol} mono>{data.protocol ?? '—'}</Row>
          <Row label={s.cipher} mono>{data.cipher ?? '—'}</Row>
          <Row label={s.keyExchange} mono>{data.keyExchange ?? '—'}</Row>
          <Row label={s.alpn} mono>{data.alpn ?? '—'}</Row>
          {leaf && (
            <>
              <Row label={s.key} mono>{leaf.keyType || '—'}</Row>
              <Row label={s.signature} mono>{leaf.signature ?? '—'}</Row>
              <Row label={s.serial} mono>{leaf.serial}</Row>
              <Row label={s.fingerprint} mono>{leaf.fingerprint256}</Row>
            </>
          )}
        </Card>

        <Card title={s.versions}>
          <Checks
            items={Object.entries(data.versions).map(([version, ok]) => {
              const legacy = version === 'TLSv1' || version === 'TLSv1.1';
              // Not offering an old version is right; not offering a new one is only a pity.
              return { ok: ok ? (legacy ? null : true) : legacy ? true : null, label: VERSION_LABEL[version] ?? version, value: ok ? <Mono>{data.ciphers[version as keyof typeof data.ciphers]}</Mono> : s.notSupported };
            })}
          />
        </Card>

        <Card title={s.chain}>
          <Table
            columns={[s.subject, s.issuer, s.validity, s.key]}
            rows={data.chain.map((cert) => [cert.subject, cert.issuer, `${date(cert.validFrom, locale)} – ${date(cert.validTo, locale)}`, cert.keyType || '—'])}
            mono={[3]}
            nowrap={[2, 3]}
            stack
          />
        </Card>

        {leaf && leaf.san.length > 0 && (
          <Card title={s.san} aside={<span className="font-mono">{leaf.san.length}</span>}>
            <div className="pt-3">
              <FilterList t={t} clearLabel={common.clear} items={leaf.san.map((name) => ({ text: name, node: name }))} wide />
            </div>
          </Card>
        )}
      </More>
    </>
  );
}
