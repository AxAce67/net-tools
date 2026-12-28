'use client';

import type { ReactNode } from 'react';
import type { DnsData } from '@/lib/server/dnsCheck';
import { fill, listText } from '@/i18n/text';
import { Badge, Card, Checks, Hero, More, Muted, Note, Table } from '../../ui';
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
  // One row per record, the type written once, so each value keeps its own TTL.
  const rows: ReactNode[][] = Object.entries(data.records).flatMap(([type, answers]) =>
    answers === null
      ? [[type, <Muted key="u">{common.unknown}</Muted>, '']]
      : answers.map((a, i) => [
          i === 0 ? <span className="font-semibold">{type}</span> : '',
          <Mono key="v">
            <Value type={type} data={a.data} />
          </Mono>,
          <Muted key="t">{ttlText(a.ttl, locale)}</Muted>,
        ]),
  );
  const count = Object.values(data.records).reduce((n, answers) => n + (answers?.length ?? 0), 0);
  const empty = Object.entries(data.records).filter(([, answers]) => answers && answers.length === 0).map(([type]) => type);
  return (
    <>
      <Hero note={addresses.length > 1 ? `${d.address} ${fill(d.moreAddresses, { count: addresses.length - 1 })}` : addresses.length ? d.address : d.noAddress}>{addresses[0] ?? data.status}</Hero>
      <Checks
        items={[
          { ok: data.dnssec.signed ? data.dnssec.validated : null, label: d.dnssec, value: data.dnssec.signed ? listText(locale, [d.signed, data.dnssec.validated ? d.validated : d.notValidated]) : d.unsigned },
          { ok: consistent ? true : null, label: d.compare, value: consistent ? d.same : d.differs },
        ]}
      />
      <div className="mt-8">
        <Card title={d.records} aside={<span className="font-mono">{fill(d.count, { count })}</span>}>
          <Table columns={[t.cols.type, t.cols.value, 'TTL']} rows={rows} nowrap={[0, 2]} />
          {empty.length > 0 && (
            <Note>
              {d.none}: <span className="font-mono">{empty.join(', ')}</span>
            </Note>
          )}
        </Card>
      </div>
      <More label={d.compare}>
      <Card title={d.compare} aside={<Badge tone={consistent ? 'good' : 'warn'}>{consistent ? common.tone.good : common.tone.warn}</Badge>}>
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
      </Card>
      </More>
    </>
  );
}
