'use client';

import { useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { fill, listText, withNote } from '@/i18n/text';
import { dmarcStrength, spfStrength, type Strength } from '@/lib/mailPolicy';
import type { MailData } from '@/lib/server/mail';
import SearchBox from '../../SearchBox';
import { Badge, Checks, Hero, More, Muted, Row, Status, Table, type Tone } from '../../ui';
import { DmarcMaker, SpfMaker } from './RecordMaker';
import SmtpCheck from './SmtpCheck';
import { Mono, ToolLink, type ResultProps } from './shared';

const TONES: Record<Strength, Tone> = { good: 'good', weak: 'warn', broken: 'bad', missing: 'bad' };

function mailTones(data: MailData): Record<'mx' | 'spf' | 'dkim' | 'dmarc', Tone> {
  return {
    // No MX is normal for a domain without mail.
    mx: data.mx.records.length || data.mx.nullMx ? 'good' : 'neutral',
    spf: TONES[spfStrength(data.spf)],
    dkim: data.dkim.state === 'found' ? 'good' : data.dkim.state === 'none' && data.mx.records.length ? 'warn' : 'neutral',
    dmarc: TONES[dmarcStrength(data.dmarc?.policy ?? null)],
  };
}

const okOf = (tone: Tone) => (tone === 'good' ? true : tone === 'bad' ? false : tone === 'neutral' ? ('info' as const) : null);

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
  const guide = useSearchParams().get('guide');
  const receiving = guide === 'receive';
  const sending = guide === 'junk';
  const tones = mailTones(data);
  const policy = data.dmarc?.policy;
  const label = (tone: Tone) => (tone === 'neutral' ? '—' : common.tone[tone]);
  // Forged mail is stopped by DMARC with SPF; the rest adds to that.
  const guarded = tones.dmarc === 'good' && tones.spf === 'good';
  const open = tones.dmarc === 'bad' && tones.spf === 'bad';
  const inbound = <>
      <More label={m.mx} open={receiving} aside={<Badge tone={tones.mx}>{label(tones.mx)}</Badge>}>
        {data.mx.nullMx ? (
          <Row label="MX">{m.nullMx}</Row>
        ) : data.mx.records.length ? (
          <Table columns={[m.priority, t.cols.host]} rows={data.mx.records.map((r) => [`${r.priority}`, <ToolLink key="h" tool="dns" q={r.host} />])} mono={[0, 1]} />
        ) : (
          <Row label="MX">{m.noMx}</Row>
        )}
      </More>

      {!data.mx.nullMx && <SmtpCheck domain={data.domain} enforced={data.mtaSts.enforced} t={t} locale={locale} />}
  </>;
  return (
    <>
      <Hero tone={guarded ? 'good' : open ? 'bad' : 'warn'}>
        {open ? m.open : guarded ? m.protected : m.gaps}
      </Hero>
      <Checks
        items={[
          {
            ok: okOf(tones.mx),
            label: m.short.mx,
            value: data.mx.nullMx ? m.nullMx : data.mx.records.length ? <span className="font-mono text-sm">{data.mx.records[0].host}{data.mx.records.length > 1 ? ` ${fill(m.short.more, { count: data.mx.records.length - 1 })}` : ''}</span> : m.noMx,
          },
          { ok: okOf(tones.spf), label: m.short.spf, value: !data.spf ? m.short.missing : tones.spf === 'good' ? m.short.present : tones.spf === 'bad' ? m.short.broken : m.short.weak, hint: data.spf ? undefined : t.check.advice.spf },
          { ok: okOf(tones.dkim), label: m.short.dkim, value: data.dkim.found.length ? withNote(locale, m.short.present, listText(locale, data.dkim.found.map((k) => k.selector))) : m.dkimStates[data.dkim.state], hint: data.dkim.state === 'none' ? t.check.advice.dkim : data.dkim.state === 'found' || data.dkim.state === 'off' ? undefined : m.dkimHint },
          { ok: okOf(tones.dmarc), label: m.short.dmarc, value: !data.dmarc ? m.short.missing : (m.policies[policy ?? ''] ?? policy ?? '—'), hint: tones.dmarc === 'good' ? undefined : t.check.advice.dmarc },
          ...(!data.mx.nullMx?[{label:'MTA-STS',ok:data.mtaSts.enforced?true:undefined,value:data.mtaSts.enforced?'enforce':data.mtaSts.record?m.mtaStsOff:m.notSet}]:[]),
          ...(data.spf?.services.length ? [{ label: m.senders, value: listText(locale, data.spf.services) }] : []),
        ]}
      />
      {receiving && !data.mx.records.length && <p className="my-3 text-sm">{locale === 'ja' ? '受信側の MX 設定を確認してください。メールを受け取らないドメインもあります。' : 'Check the receiving domain’s MX setup. Some domains intentionally accept no mail.'}</p>}
      {sending && <p className="my-3 text-sm">{locale === 'ja' ? '実際の送信 IP と署名は、受信したメールのヘッダーで確認できます。' : 'Check the received headers for the actual sender IP and signature.'}</p>}
      {!sending && inbound}
      <More open={sending} label={m.spf} aside={<Badge tone={tones.spf}>{label(tones.spf)}</Badge>}>
        {data.spf ? (
          <>
            <Row label="TXT" mono>{data.spf.record}</Row>
            {data.spf.record.split(/\s+/).filter(tag=>/^include:|^redirect=/i.test(tag)).map((tag,i)=><Row key={i} label={tag.split(/[:=]/)[0]} mono>{tag.slice(tag.search(/[:=]/)+1)}</Row>)}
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

      <More open={sending} label={m.dmarc} aside={<Badge tone={tones.dmarc}>{label(tones.dmarc)}</Badge>}>
        {data.dmarc ? (
          <>
            <Row label="TXT" mono>{data.dmarc.record}</Row>
            {['adkim','aspf','sp','pct','ruf'].map(tag=>data.dmarc?.tags[tag] && <Row key={tag} label={tag} mono>{data.dmarc.tags[tag]}</Row>)}
            {data.dmarc.from !== data.domain && <Row label="">{fill(m.dmarcInherited, { domain: data.dmarc.from })}</Row>}
            <Row label={m.policy}>{m.policies[policy ?? ''] ?? policy ?? '—'}</Row>
            {data.dmarc.tags.rua && <Row label={m.reports} mono>{data.dmarc.tags.rua}</Row>}
          </>
        ) : (
          <Row label="TXT">{m.dmarcMissing}</Row>
        )}
      </More>

      <More open={sending} label={m.dkim} aside={<Badge tone={tones.dkim}>{label(tones.dkim)}</Badge>}>
        {data.dkim.found.length ? (
          <Table
            columns={[t.cols.selector, 'k=', 'TXT']}
            rows={data.dkim.found.map((k) => [
              `${k.selector}._domainkey`,
              /(?:^|;)\s*k=([^;]+)/i.exec(k.record)?.[1] ?? 'rsa',
              <span key="r" className="break-all">
                {k.record}
              </span>,
            ])}
            mono={[0, 1]}
            stack
          />
        ) : (
          <Row label={m.dkimFound}>{data.dkim.state === 'none' || data.dkim.state === 'off' ? m.dkimStates[data.dkim.state] : fill(m.dkimNone, { count: data.dkim.checked })}</Row>
        )}
        <SelectorForm label={m.selector} />
      </More>

      {sending && inbound}
      <More label={data.spf ? t.maker.spfChange : t.maker.spfNew} open={tones.spf === 'bad'}>
        <SpfMaker data={data} t={t} common={common} locale={locale} />
      </More>
      <More label={data.dmarc ? t.maker.dmarcChange : t.maker.dmarcNew} open={tones.dmarc === 'bad'}>
        <DmarcMaker data={data} t={t} common={common} locale={locale} />
      </More>
      <More label={[m.mtaSts, m.tlsRpt, m.bimi].join(common.sep)}>
        <Row label={m.mtaSts}>{data.mtaSts.record ? <><Mono>{data.mtaSts.record}</Mono>{!data.mtaSts.enforced && <span className="block text-sm">{m.mtaStsOff}</span>}</> : <Muted>{m.notSet}</Muted>}</Row>
        {data.mtaSts.policy && (
          <Row label="mta-sts.txt">
            <pre className="whitespace-pre-wrap break-all font-mono text-[13px]">{data.mtaSts.policy}</pre>
          </Row>
        )}
        <Row label={m.tlsRpt}>{data.tlsRpt ? <Mono>{data.tlsRpt}</Mono> : <Muted>{m.notSet}</Muted>}</Row>
        <Row label={m.bimi}>{data.bimi ? <Mono>{data.bimi}</Mono> : <Muted>{m.notSet}</Muted>}</Row>
      </More>
    </>
  );
}
