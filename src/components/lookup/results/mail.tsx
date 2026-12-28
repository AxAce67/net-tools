'use client';

import { useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { fill, listText, withNote } from '@/i18n/text';
import type { MailData } from '@/lib/server/mail';
import SearchBox from '../../SearchBox';
import { Badge, Checks, Hero, More, Muted, Row, Status, Table, type Tone } from '../../ui';
import { Mono, ToolLink, type ResultProps } from './shared';

function mailTones(data: MailData): Record<'mx' | 'spf' | 'dkim' | 'dmarc', Tone> {
  const policy = data.dmarc?.tags.p?.toLowerCase();
  const spf: Tone = !data.spf
    ? 'bad'
    : data.spf.count > 1 || data.spf.lookups > data.spf.limit || data.spf.all === '+' || data.spf.all === ''
      ? 'bad'
      : data.spf.all === '-' || data.spf.all === '~' || (data.spf.all === null && /\sredirect=/i.test(data.spf.record))
        ? 'good'
        : 'warn';
  const dmarc: Tone = !data.dmarc ? 'bad' : policy === 'reject' || policy === 'quarantine' ? 'good' : 'warn';
  const dkim: Tone = data.dkim.found.length ? 'good' : 'warn';
  const mx: Tone = data.mx.records.length || data.mx.nullMx ? 'good' : 'warn';
  return { mx, spf, dkim, dmarc };
}

const okOf = (tone: Tone) => (tone === 'good' ? true : tone === 'bad' ? false : null);

function SelectorForm({ label }: { label: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [value, setValue] = useState(params.get('selector') ?? '');
  function submit() {
    const next = new URLSearchParams(params.toString());
    if (value.trim()) next.set('selector', value.trim());
    else next.delete('selector');
    router.replace(`${pathname}?${next}`);
  }
  return (
    <div className="my-3 max-w-md">
      <SearchBox id="selector" value={value} onChange={setValue} onSubmit={submit} placeholder={label} submit="OK" icon={false} />
    </div>
  );
}

export function MailResult({ data, t, common, locale }: ResultProps<MailData>) {
  const m = t.mail;
  const tones = mailTones(data);
  const policy = data.dmarc?.tags.p?.toLowerCase();
  const label = (tone: Tone) => (tone === 'neutral' ? '—' : common.tone[tone]);
  const good = Object.values(tones).filter((tone) => tone === 'good').length;
  return (
    <>
      <Hero tone={tones.dmarc === 'good' && tones.spf === 'good' ? (good === 4 ? 'good' : 'warn') : tones.dmarc === 'bad' && tones.spf === 'bad' ? 'bad' : 'warn'}>
        {tones.dmarc === 'bad' && tones.spf === 'bad' ? m.open : good === 4 ? m.protected : m.gaps}
      </Hero>
      <Checks
        items={[
          {
            ok: okOf(tones.mx),
            label: m.short.mx,
            value: data.mx.nullMx ? m.nullMx : data.mx.records.length ? <span className="font-mono text-sm">{data.mx.records[0].host}{data.mx.records.length > 1 ? ` ${fill(m.short.more, { count: data.mx.records.length - 1 })}` : ''}</span> : m.noMx,
          },
          { ok: okOf(tones.spf), label: m.short.spf, value: !data.spf ? m.short.missing : tones.spf === 'good' ? m.short.present : m.short.weak, hint: data.spf ? undefined : t.check.advice.spf },
          { ok: okOf(tones.dkim), label: m.short.dkim, value: data.dkim.found.length ? withNote(locale, m.short.present, listText(locale, data.dkim.found.map((k) => k.selector))) : m.short.notFound },
          { ok: okOf(tones.dmarc), label: m.short.dmarc, value: !data.dmarc ? m.short.missing : (m.policies[policy ?? ''] ?? policy ?? '—'), hint: tones.dmarc === 'good' ? undefined : t.check.advice.dmarc },
        ]}
      />
      <More label={m.mx} aside={<Badge tone={tones.mx}>{label(tones.mx)}</Badge>}>
        {data.mx.nullMx ? (
          <Row label="MX">{m.nullMx}</Row>
        ) : data.mx.records.length ? (
          <Table columns={[m.priority, t.cols.host]} rows={data.mx.records.map((r) => [`${r.priority}`, <ToolLink key="h" tool="dns" q={r.host} />])} mono={[0, 1]} />
        ) : (
          <Row label="MX">{m.noMx}</Row>
        )}
      </More>

      <More label={m.spf} aside={<Badge tone={tones.spf}>{label(tones.spf)}</Badge>}>
        {data.spf ? (
          <>
            <Row label="TXT" mono>{data.spf.record}</Row>
            {data.spf.count > 1 && (
              <Row label="!">
                <Status ok={false}>{fill(m.spfMultiple, { count: data.spf.count })}</Status>
              </Row>
            )}
            <Row label={m.spfAll}>
              {data.spf.all !== null ? (m.allMeanings[data.spf.all] ?? data.spf.all) : /\sredirect=/i.test(data.spf.record) ? m.redirect : <Muted>—</Muted>}
            </Row>
            <Row label={m.spfLookups}>
              <Status ok={data.spf.lookups <= data.spf.limit}>
                <span className="font-mono">
                  {data.spf.lookups} / {data.spf.limit}
                </span>
                {data.spf.lookups > data.spf.limit && ` — ${fill(m.spfTooMany, { limit: data.spf.limit })}`}
              </Status>
            </Row>
          </>
        ) : (
          <Row label="TXT">{m.spfMissing}</Row>
        )}
      </More>

      <More label={m.dmarc} aside={<Badge tone={tones.dmarc}>{label(tones.dmarc)}</Badge>}>
        {data.dmarc ? (
          <>
            <Row label="TXT" mono>{data.dmarc.record}</Row>
            {data.dmarc.from !== data.domain && <Row label="">{fill(m.dmarcInherited, { domain: data.dmarc.from })}</Row>}
            <Row label={m.policy}>{m.policies[policy ?? ''] ?? policy ?? '—'}</Row>
            {data.dmarc.tags.rua && <Row label={m.reports} mono>{data.dmarc.tags.rua}</Row>}
          </>
        ) : (
          <Row label="TXT">{m.dmarcMissing}</Row>
        )}
      </More>

      <More label={m.dkim} aside={<Badge tone={tones.dkim}>{label(tones.dkim)}</Badge>}>
        {data.dkim.found.length ? (
          <Table
            columns={[t.cols.selector, 'TXT']}
            rows={data.dkim.found.map((k) => [
              `${k.selector}._domainkey`,
              <span key="r" className="break-all">
                {k.record}
              </span>,
            ])}
            mono={[0, 1]}
            stack
          />
        ) : (
          <Row label={m.dkimFound}>{fill(m.dkimNone, { count: data.dkim.checked })}</Row>
        )}
        <SelectorForm label={m.selector} />
      </More>

      <More label={[m.mtaSts, m.tlsRpt, m.bimi].join(common.sep)}>
        <Row label={m.mtaSts}>{data.mtaSts.record ? <Mono>{data.mtaSts.record}</Mono> : <Muted>{m.notSet}</Muted>}</Row>
        {data.mtaSts.policy && (
          <Row label="mta-sts.txt">
            <pre className="whitespace-pre-wrap break-all font-mono text-xs">{data.mtaSts.policy}</pre>
          </Row>
        )}
        <Row label={m.tlsRpt}>{data.tlsRpt ? <Mono>{data.tlsRpt}</Mono> : <Muted>{m.notSet}</Muted>}</Row>
        <Row label={m.bimi}>{data.bimi ? <Mono>{data.bimi}</Mono> : <Muted>{m.notSet}</Muted>}</Row>
      </More>
    </>
  );
}
