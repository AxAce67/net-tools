'use client';

import Link from 'next/link';

import { kindOf } from '@/lib/query';

import { RegionalWeb } from './Insights';

import type { Locale } from '@/i18n/locales';
import { fill, withNote } from '@/i18n/text';
import type { SslData } from '@/lib/server/tls';
import { issuerName } from '@/lib/verdicts';
import { Progress } from '../../shadcn/progress';
import { Badge, Checks, CopyButton, Hero, More, Note, Row, type Tone } from '../../ui';
import FilterList from './FilterList';
import { date, HostLink, Mono, ToolLink, type ResultProps } from './shared';

const VERSION_LABEL: Record<string, string> = { 'TLSv1.3': 'TLS 1.3', 'TLSv1.2': 'TLS 1.2', 'TLSv1.1': 'TLS 1.1', TLSv1: 'TLS 1.0' };

const BAR: Record<Tone, string> = { good: 'bg-good/20 *:bg-good', warn: 'bg-warn/20 *:bg-warn', bad: 'bg-bad/20 *:bg-bad', neutral: '' };

/** How much of the certificate's life is over, between its two dates. */
function Lifetime({ from, to, tone, label, locale }: { from: string; to: string; tone: Tone; label: string; locale: Locale }) {
  const [start, end] = [new Date(from).getTime(), new Date(to).getTime()];
  const used = Math.min(100, Math.max(0, ((Date.now() - start) / (end - start)) * 100));
  return (
    <div className="mt-4">
      <Progress value={used} aria-label={label} className={BAR[tone]} />
      <div className="mt-2 flex justify-between text-[13px]">
        <span>{date(from, locale)}</span>
        <span>{date(to, locale)}</span>
      </div>
    </div>
  );
}

export function SslResult({ data, t, common, locale }: ResultProps<SslData>) {
  const s = t.ssl;
  const leaf = data.chain.at(0);
  const weak = data.versions.TLSv1 || data.versions['TLSv1.1'];
  const unsure = !weak && (data.versions.TLSv1 === null || data.versions['TLSv1.1'] === null); // the server stayed silent
  const over = !!leaf && leaf.daysLeft < 0;
  const bad = !leaf || !data.authorized || over || data.revoked === true;
  const tone: Tone = bad ? 'bad' : leaf.endsSoon ? 'warn' : 'good';
  const reason = data.revoked ? s.errors.CERT_REVOKED : (s.errors[data.authorizationError ?? ''] ?? data.authorizationError);
  const until = leaf && fill(over ? s.sinceDate : s.untilDate, { date: date(leaf.validTo, locale) ?? '', days: Math.abs(leaf.daysLeft) });
  return (
    <>
      <Hero tone={tone} note={over || !bad ? until : <span className="inline-block first-letter:uppercase">{reason}</span>} extra={leaf && <Lifetime from={leaf.validFrom} to={leaf.validTo} tone={tone} label={s.validity} locale={locale} />}>
        {over ? s.over : bad ? s.invalid : tone === 'warn' ? s.soon : s.valid}
      </Hero>
      <Checks
        items={[
          { ok: weak ? null : unsure ? 'info' : true, label: s.versions, value: weak ? s.weak : unsure ? common.unknown : s.modernOnly, hint: weak ? t.check.advice.oldTls : undefined },
          ...(data.authorized ? [{ ok: data.revoked === null ? ('info' as const) : !data.revoked, label: s.revocation, value: data.revoked === null ? s.revokedUnknown : data.revoked ? s.revoked : s.notRevoked }] : []),
          { ok: data.postQuantum ? true : ('info' as const), label: s.quantum, value: data.postQuantum === null ? common.unknown : data.postQuantum ? s.quantumYes : s.quantumNo, hint: data.postQuantum === false ? s.quantumHint : undefined },
          { label: s.issuer, value: leaf ? issuerName(leaf, locale) : '—' },
          { label: s.checked, value: leaf?.organization ? withNote(locale, leaf.organization, leaf.country) : s.domainOnly },
        ]}
      />
      <Link className="my-2 inline-block text-sm" href={`/${locale}/certificate`}>{locale==='ja'?'手元の証明書を開く':'Open a local certificate'} →</Link>
      {kindOf(data.host)==='domain'&&<Link className="my-2 ml-4 inline-block text-sm" href={`/${locale}/tools/expiry?q=${encodeURIComponent(data.host)}`}>{locale==='ja'?'証明書の期限を管理':'Track expiration'} →</Link>}
      <More label={s.chain} aside={data.chain.length} open={tone !== 'good' || data.chain.some((cert) => cert.link === 'mismatch' || cert.validity !== 'current')}>
        <ol className="ml-3">
          {data.chain.map((cert, i) => (
            <li key={cert.fingerprint256} className="relative pb-5 pl-6 last:pb-0">
              {i + 1 < data.chain.length && (
                <span aria-hidden className={`absolute top-5 bottom-0 left-0 border-l-2 ${cert.link === 'verified' ? 'border-good/60' : cert.link === 'mismatch' ? 'border-dashed border-bad' : 'border-dashed border-border'}`} />
              )}
              <span aria-hidden className="absolute -left-3 top-0 grid size-6 place-items-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground">{i + 1}</span>
              <div className="flex flex-wrap items-center gap-2">
                <strong className="break-all text-base">{cert.subject}</strong>
                <Badge tone={cert.validity === 'current' ? cert.endsSoon ? 'warn' : 'neutral' : 'bad'}>{s.state[cert.validity]}</Badge>
                <Badge tone={cert.link === 'verified' ? 'good' : cert.link === 'mismatch' ? 'bad' : 'neutral'}>{s.link[cert.link]}</Badge>
              </div>
              <p className="mt-2 break-all text-sm">{s.issuer} · {cert.issuer}</p>
              <p className="mt-1 text-[13px] tabular-nums text-muted-foreground">{date(cert.validFrom, locale)} – {date(cert.validTo, locale)}</p>
              <details className="mt-1">
                <summary className="cursor-pointer py-1 text-[13px] text-primary">{s.key} · {s.signature} · SHA-256</summary>
                <Row label={s.key} mono>{cert.keyType || '—'}</Row>
                <Row label={s.signature} mono>{cert.signature ?? '—'}</Row>
                <Row label={s.serial} mono><span className="break-all">{cert.serial}</span></Row>
                <Row label={s.fingerprint} mono><span className="break-all">{cert.fingerprint256}</span>
                  <CopyButton small text={cert.fingerprint256} labels={{ copy: common.copy + ' SHA-256', copied: common.copied }} /></Row>
              </details>
            </li>
          ))}
        </ol>
        <Note>{s.chainNote}</Note>
      </More>

      {kindOf(data.host)==='domain' && <RegionalWeb host={data.host} common={common}/>}
      <More label={s.certDetails}>
          <Row label="OCSP stapling">{data.ocspStapled ? (locale === 'ja' ? '応答あり（内容は未検証）' : 'Present, not validated') : (locale === 'ja' ? '応答なし' : 'Absent')}</Row>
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
      </More>

      <More label={s.versions}>
          <Checks
            items={Object.entries(data.versions).map(([version, ok]) => {
              const legacy = version === 'TLSv1' || version === 'TLSv1.1';
              // Not offering an old version is right; not offering a new one is only a pity.
              return { ok: ok === null ? ('info' as const) : ok ? (legacy ? null : true) : legacy ? true : null, label: VERSION_LABEL[version] ?? version, value: ok ? <Mono>{data.ciphers[version as keyof typeof data.ciphers]}</Mono> : ok === null ? common.unknown : s.notSupported };
            })}
          />
      </More>

      {leaf && leaf.san.length > 0 && (
        <More label={s.san} aside={leaf.san.length}>
              <FilterList t={t} clearLabel={common.clear} items={leaf.san.map((name) => ({ text: name, node: /^IP Address:/.test(name) ? name : <HostLink host={name} lookUp={t.lookUp} /> }))} wide />
        </More>
      )}
    </>
  );
}
