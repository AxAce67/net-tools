'use client';

import type { Locale } from '@/i18n/locales';
import type { DnsData } from '@/lib/server/dnsCheck';
import { fill, listText } from '@/i18n/text';
import { Card, Checks, Hero, More, Muted, Note, Table } from '../../ui';
import { Lines, Mono, ToolLink, ttlText, type ResultProps } from './shared';

const RESOLVER_NAMES: Record<string, string> = { cloudflare: 'Cloudflare', google: 'Google', nextdns: 'NextDNS' };

function dnsConsistent(data: Extract<DnsData, { kind: 'domain' }>) {
  const rows = [...data.compare, ...data.authoritative].filter((r) => !r.error);
  const answers = rows.map((r) => `${r.a.join(',')}|${r.aaaa.join(',')}`);
  return answers.every((a) => a === answers[0]);
}

const withoutDot = (name: string) => name.replace(/\.$/, '');

/** A record's value, with the address or host in it linked to the tool that knows more. */
function Value({ type, data }: { type: string; data: string }) {
  if (type === 'A' || type === 'AAAA') return <ToolLink tool="ipinfo" q={data} />;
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
function Answers({ type, answers, otherTexts, locale }: { type: string; answers: Answer[]; otherTexts: string; locale: Locale }) {
  const list = (items: Answer[]) => (
    <ul>
      {items.map((a, i) => (
        <li key={i} className="flex justify-between gap-4 py-1">
          <Mono>
            <Value type={type} data={a.data} />
          </Mono>
          <span className="shrink-0 text-[13px] text-muted-foreground" title="TTL">
            {ttlText(a.ttl, locale)}
          </span>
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
  if (data.kind === 'ip') {
    return (
      <>
        <Hero note={d.ptr}>{data.ptr.length ? withoutDot(data.ptr[0].data) : d.none}</Hero>
        <Table
          columns={[d.ptrName, 'PTR', 'TTL']}
          rows={data.ptr.length ? data.ptr.map((a, i) => [i === 0 ? data.name : '', <ToolLink key="p" tool="dns" q={withoutDot(a.data)} />, ttlText(a.ttl, locale)]) : [[data.name, <Muted key="n">{data.status}</Muted>, '']]}
          mono={[0, 1]}
          nowrap={[2]}
          stack
        />
      </>
    );
  }

  const consistent = dnsConsistent(data);
  const addresses = [...(data.records.A ?? []), ...(data.records.AAAA ?? [])].map((a) => a.data);
  const groups = Object.entries(data.records).flatMap(([type, answers]) => (answers === null || answers.length ? [{ type, answers }] : []));
  const count = groups.reduce((n, group) => n + (group.answers?.length ?? 0), 0);
  const signed = data.dnssec.signed;
  return (
    <>
      <Hero tone={data.dnssec.broken ? 'bad' : undefined} note={data.dnssec.broken ? d.brokenNote : addresses.length > 1 ? fill(d.moreAddresses, { domain: data.domain, count: addresses.length - 1 }) : addresses.length ? fill(d.address, { domain: data.domain }) : undefined}>
        {data.dnssec.broken ? d.broken : addresses[0] ?? (data.status === 'SERVFAIL' ? t.errors.dns_failed : data.status === 'NXDOMAIN' ? t.errors.unknown_name : d.noAddress)}
      </Hero>
      {count > 0 && !data.dnssec.broken && (
        <Checks
          items={[
            { ok: signed ? data.dnssec.validated : 'info', label: d.dnssec, value: signed ? listText(locale, [d.signed, data.dnssec.validated ? d.validated : d.notValidated]) : d.unsigned },
            { ok: consistent ? true : 'info', label: d.compare, value: consistent ? d.same : d.differs },
          ]}
        />
      )}
      {groups.length > 0 && (
        <div className="mt-8">
          <Card title={d.records} aside={fill(d.count, { count })}>
            <dl className="divide-y divide-border">
              {groups.map(({ type, answers }) => (
                <div key={type} className="gap-4 py-3 sm:flex">
                  <dt className="mb-1 flex shrink-0 items-baseline gap-2 sm:mb-0 sm:block sm:w-44">
                    <span className="font-semibold">{type}</span>
                    {d.types[type] && <span className="text-[13px] text-muted-foreground sm:block">{d.types[type]}</span>}
                  </dt>
                  <dd className="min-w-0 flex-1">{answers === null ? <Muted>{common.unknown}</Muted> : <Answers type={type} answers={answers} otherTexts={d.otherTexts} locale={locale} />}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>
      )}
      <More label={d.compare}>
        <Table
          columns={[t.cols.server, 'A', 'AAAA']}
          rows={[
            ...data.compare.map((c) => [RESOLVER_NAMES[c.resolver] ?? c.resolver, c.error ? <Muted key="e">{common.unknown}</Muted> : <Lines items={c.a} />, c.error ? '' : <Lines items={c.aaaa} />]),
            ...data.authoritative.map((a) => [
              <span key="s">
                <span className="text-xs text-muted-foreground">{d.authoritative}</span>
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
