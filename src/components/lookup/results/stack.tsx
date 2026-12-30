'use client';

import { fill, listText, withNote } from '@/i18n/text';
import type { StackData } from '@/lib/server/stack';
import { companyName, issuerName, runBy } from '@/lib/verdicts';
import { Checks, Footnote, Hero, More, Table } from '../../ui';
import { Lines, Mono, ToolLink, type ResultProps } from './shared';

export function StackResult({ data, t, common, locale }: ResultProps<StackData>) {
  const s = t.stack;
  const named = (name: string) => companyName(name, locale);
  const names = (...categories: string[]) => data.findings.filter((f) => categories.includes(f.category)).map((f) => named(f.name));
  const list = (items: string[]) => (items.length ? items.join(common.sep) : s.unknown);
  const orgs = [...new Set(data.networks.map((n) => (n.org ? withNote(locale, n.org, n.asn ? `AS${n.asn}` : null) : n.ip)))];
  const protocols = [data.protocols.http3 ? 'HTTP/3' : data.protocols.http2 ? 'HTTP/2' : null, data.protocols.tls?.replace('TLSv', 'TLS '), data.protocols.hsts ? 'HSTS' : null].filter(Boolean);
  const carriers = names('cdn', 'hosting');
  return (
    <>
      <Hero note={carriers.length || orgs.length ? s.heroNote : undefined}>{carriers[0] ?? orgs[0] ?? s.unknown}</Hero>
      <p className="mb-3 px-1 text-sm text-muted-foreground">{locale === 'ja' ? '公開情報からの推定です。CDN の背後にある配信元は特定できない場合があります。' : 'Inferred from public signals. A CDN may hide the origin server.'}</p>
      <Checks
        items={[
          ...(carriers.length > 1 ? [{ label: s.delivery, value: list(carriers.slice(1)) }] : []),
          { label: s.network, value: orgs.length ? listText(locale, orgs) : s.unknown },
          { label: s.software, value: list(names('server', 'framework', 'cms')) },
          { label: s.dns, value: runBy('dns', data, s, locale) },
          { label: s.mail, value: runBy('mail', data, s, locale) },
          { label: s.certificate, value: data.certificate ? fill(s.certValue, { issuer: issuerName(data.certificate, locale), days: data.certificate.daysLeft }) : s.unknown },
          { label: s.protocols, value: protocols.length ? protocols.join(common.sep) : s.unknown },
          ...(names('service', 'analytics', 'library', 'security').length ? [{ label: s.extras, value: list(names('service', 'analytics', 'library', 'security')) }] : []),
        ]}
      />
      {data.findings.length > 0 && (
        <More label={s.evidenceTitle} aside={data.findings.length}>
          <Table
            columns={[s.cols.name, s.cols.kind, s.cols.evidence]}
            rows={data.findings.map((f) => [named(f.name), s.categories[f.category] ?? f.category, <Mono key="e">{f.evidence}</Mono>])}
            nowrap={[0, 1]}
            stack
          />
        </More>
      )}
      {data.services.length > 0 && (
        <More label={s.servicesTitle} aside={data.services.length}>
          <Table columns={[s.cols.name, s.cols.evidence]} rows={data.services.map((x) => [x.name, <Mono key="e">{x.evidence}</Mono>])} stack />
          <Footnote>{s.servicesNote}</Footnote>
        </More>
      )}
      <More label={s.dnsTitle}>
        <Table
          columns={[s.cols.kind, s.cols.value]}
          rows={[
            ...(data.cnames.length ? [['CNAME', <Mono key="c">{data.cnames.join(', ')}</Mono>]] : []),
            ...data.networks.map((n) => [
              'IP',
              <span key={n.ip} className="font-mono text-[13px]">
                <ToolLink tool="ipinfo" q={n.ip} />
                {n.org ? `  ${n.org}` : ''}
              </span>,
            ]),
            ['NS', data.nameServers.length ? <Lines key="ns" items={data.nameServers} /> : '—'],
            ['MX', data.mailServers?.length ? <Lines key="mx" items={data.mailServers} /> : '—'],
          ]}
          nowrap={[0]}
        />
      </More>
      <Footnote>{s.note}</Footnote>
    </>
  );
}
