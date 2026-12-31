'use client';

import {useLocale} from '@/i18n/useLocale';
import Link from 'next/link';

import { ResolverPanel } from './Insights';

import { answerGroups } from '@/lib/comparisons';
import { useState } from 'react';
import type { Locale } from '@/i18n/locales';
import type { DnsData } from '@/lib/server/dnsCheck';
import { fill } from '@/i18n/text';
import { dnsVerdict } from '@/lib/verdicts';
import { Badge, Card, Checks, CopyButton, Hero, pill, More, Muted, Note, Table } from '../../ui';
import { Lines, Mono, ToolLink, ttlText, type ResultProps } from './shared';

const RESOLVER_NAMES: Record<string, string> = { cloudflare: 'Cloudflare', google: 'Google', nextdns: 'NextDNS' };

const withoutDot = (name: string) => name.replace(/\.$/, '');

/** A record's value, with the address or host in it linked to the tool that knows more. */
function Value({ type, data }: { type: string; data: string }) {
  const locale=useLocale();
  if (type === 'A' || type === 'AAAA') return <><ToolLink tool="ipinfo" q={data} /><span className="flex flex-wrap gap-x-4 font-sans text-xs">
    {['ping','bgp','ssl'].map(id=><Link key={id} className="inline-flex min-h-9 items-center" href={`/${locale}/lookup/${id}?q=${encodeURIComponent(data)}`}>{id==='ssl'?'TLS':id==='bgp'?'BGP':'ping'}</Link>)}
  </span></>;
  if (type === 'NS' || type === 'CNAME') return <ToolLink tool="dns" q={withoutDot(data)} />;
  if (type === 'MX') {
    const [priority, host = ''] = data.split(/\s+/);
    const name = withoutDot(host);
    return name ? (
      <>
        {priority} <ToolLink tool="dns" q={name} />
      </>
    ) : (
      data
    );
  }
  return data;
}

type Answer = { data: string; ttl: number };

/** The values of one record type, each with how long it may be reused. */
function Answers({ type, answers, otherTexts, locale, common }: { common: ResultProps<DnsData>['common']; type: string; answers: Answer[]; otherTexts: string; locale: Locale }) {
  const list = (items: Answer[]) => (
    <ul>
      {items.map((a, i) => (
        <li key={i} className="flex min-h-10 items-start gap-2 py-2">
          <span className="min-w-0 flex-1"><Mono>
            <Value type={type} data={a.data} />
          </Mono></span>
          <span className="shrink-0 text-[13px] text-muted-foreground" title={`TTL · ${a.ttl} s`}>
            {ttlText(a.ttl, locale)}
          </span>
          <CopyButton small text={a.data} labels={{ copy: common.copy + ' ' + type + ' ' + (i + 1), copied: common.copied }} />
        </li>
      ))}
    </ul>
  );
  // Large domains carry dozens of strings that only prove ownership to some
  // service; those that say something (v=spf1 …) stay in view.
  const plain = type === 'TXT' ? answers.filter((a) => !/^v=/i.test(a.data)) : [];
  if (plain.length <= 3) return list(answers);
  return (
    <>
      {list(answers.filter((a) => !plain.includes(a)))}
      <details className="group/texts">
        <summary className="inline-flex min-h-9 cursor-pointer items-center text-sm text-primary">{fill(otherTexts, { count: plain.length })}</summary>
        {list(plain)}
      </details>
    </>
  );
}

export function DnsResult({ data, t, common, locale }: ResultProps<DnsData>) {
  const d = t.dns;
  const [filter, setFilter] = useState('');
  if (data.kind === 'ip') {
    return (
      <>
        <Hero note={d.ptr}>{data.ptr.length ? withoutDot(data.ptr[0].data) : d.none}</Hero>
        <Table
          columns={[d.ptrName, 'PTR', 'TTL']}
          rows={data.ptr.length ? data.ptr.map((a, i) => [i === 0 ? data.name : '', <span key="p"><ToolLink tool="dns" q={withoutDot(a.data)} /><CopyButton small text={a.data} labels={common} /></span>, ttlText(a.ttl, locale)]) : [[data.name, <Muted key="n">{data.status}</Muted>, '']]}
          mono={[0, 1]}
          nowrap={[2]}
          stack
        />
      </>
    );
  }

  const verdict = dnsVerdict(data, t, locale, common.unknown);
  const differences = answerGroups([
    ...data.compare.map((row) => ({ ...row, name: RESOLVER_NAMES[row.resolver] ?? row.resolver })),
    ...data.authoritative.map((row) => ({ ...row, name: row.server })),
  ]);
  const groups = Object.entries(data.records).flatMap(([type, answers]) => (answers === null || answers.length ? [{ type, answers }] : []));
  const visible = filter ? groups.filter((group) => group.type === filter) : groups;
  const count = visible.reduce((n, group) => n + (group.answers?.length ?? 0), 0);
  return (
    <>
      <Hero tone={verdict.tone} note={verdict.note}>{verdict.headline}</Hero>
      <div className="flex flex-wrap gap-x-4 px-1 text-sm">{(['resolvers','delegation'] as const).map((id,i)=>
        <Link key={id} className="py-3" href={`/${locale}/tools/${id}?q=${encodeURIComponent(data.domain)}`}>{(locale==='ja'?['リゾルバー比較','委任チェック']:['Compare resolvers','Check delegation'])[i]} →</Link>)}</div>
      {verdict.checks.length > 0 && <Checks items={verdict.checks} />}
      {differences.length > 0 && (
        <Card title={locale === 'ja' ? '回答が異なるレコード' : 'Differing answers'}>
          {differences.map(({ type, groups }) => (
            <div key={type} className="py-2">
              <strong>{type}</strong>
              {groups.map(([values, names]) => <div key={values} className="mt-2 break-all text-sm">
                <span className="block text-muted-foreground">{names.join(' · ')}</span>
                <span className="font-mono">{values || d.none}</span>
              </div>)}
            </div>
          ))}
          <Note>{locale === 'ja' ? 'CDN や地域別の配信で正常に異なる場合もあります。' : 'Regional delivery and CDNs can legitimately return different addresses.'}</Note>
        </Card>
      )}
      {groups.length > 0 && (
        <div className="mt-5">
          <Card title={d.records} aside={fill(d.count, { count })}>
            <div role="group" aria-label={d.records} className="flex flex-wrap gap-1 border-b border-border py-3">
              {['', ...groups.map((group) => group.type)].map((type) => (
                <button key={type} type="button" className={`${pill(filter === type, true)} max-sm:px-2.5 max-sm:text-xs`} aria-pressed={filter === type} onClick={() => setFilter(type)}>
                  {type || d.allTypes}
                </button>
              ))}
            </div>
            <dl className="divide-y divide-border">
              {visible.map(({ type, answers }) => (
                <div key={type} className="gap-4 py-3 sm:flex">
                  <dt className="mb-1 flex shrink-0 items-baseline gap-2 sm:mb-0 sm:block sm:w-44">
                    <span className="font-semibold">{type}</span>
                    {d.types[type] && <span className="text-[13px] text-muted-foreground sm:block">{d.types[type]}</span>}
                  </dt>
                  <dd className="min-w-0 flex-1">{answers === null ? <Muted>{data.statuses[type]}</Muted> : <Answers common={common} type={type} answers={answers} otherTexts={d.otherTexts} locale={locale} />}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>
      )}
      <More label={d.delegation} aside={<span className="hidden max-w-80 truncate font-mono text-xs sm:block">{data.delegation.steps.map((step) => step.name).join(' → ')}</span>}>
        <ol className="divide-y divide-border">
          {data.delegation.steps.map((step) => (
            <li key={step.name} className="py-3">
              <div className="flex items-center justify-between gap-2">
                <strong className="break-all font-mono text-sm">{step.name === '.' ? d.root : step.name}</strong>
                {step.parent && <Badge tone={step.agrees === null ? 'neutral' : step.agrees ? 'good' : 'warn'}>
                  {step.agrees === null ? common.unknown : step.agrees ? d.matched : d.mismatch}
                </Badge>}
              </div>
              {step.server && <p className="mt-1 break-all text-sm text-muted-foreground">{step.server} → {step.name}</p>}
              <details className="mt-1" open={step.agrees === false}>
                <summary className="cursor-pointer py-1 text-[13px] text-primary">
                  {step.agrees ? 'NS' : d.resolverNs} · {step.servers.length || step.status}
                </summary>
                <div className="grid gap-3 sm:grid-cols-2">
                  {step.agrees === false && step.delegated && <div className="min-w-0">
                    <p className="text-[13px] text-muted-foreground">{d.parentNs}</p>
                    <Lines items={step.delegated} />
                  </div>}
                  <div className="min-w-0">
                    {step.agrees === false && <p className="text-[13px] text-muted-foreground">{d.resolverNs}</p>}
                    {step.servers.length ? <Lines items={step.servers} /> : step.status === 'NOERROR' ? d.none : step.status}
                  </div>
                </div>
              </details>
            </li>
          ))}
        </ol>
        <Note>{d.delegationNote} {data.delegation.truncated && d.limited}</Note>
      </More>
      <Link className="my-2 inline-block text-sm" href={`/${locale}/dnssec?q=${encodeURIComponent(data.domain)}`}>{locale==='ja'?'DNSSEC の信頼の連鎖を見る':'View DNSSEC chain'} →</Link>
      <Link className="block py-3 text-sm" href={'/'+locale+'/monitor?host='+encodeURIComponent(data.domain)+'#monitors/new'}>{locale==='ja'?'このドメインの DNS 変更を監視':'Monitor DNS changes'} →</Link>
      <ResolverPanel host={data.domain}/>
      <More label={d.compare}>
        <Table
          columns={[t.cols.server, 'A', 'AAAA']}
          rows={[
            ...data.compare.map((c) => [RESOLVER_NAMES[c.resolver] ?? c.resolver, c.error ? <Muted key="e">{common.unknown}</Muted> : <Lines items={c.a} />, c.error ? '' : <Lines items={c.aaaa} />]),
            ...data.authoritative.map((a) => [
              <span key="s">
                <span className="text-[13px] text-muted-foreground">{d.authoritative}</span>
                <span className="block break-all font-mono text-[13px]">{a.server}</span>
              </span>,
              a.error ? <Muted key="e">{common.unknown}</Muted> : <Lines items={a.a} />,
              a.error ? '' : <Lines items={a.aaaa} />,
            ]),
          ]}
          stack
        />
        <Note>
          {d.source}
        </Note>
      </More>
    </>
  );
}
