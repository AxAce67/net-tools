'use client';

import Link from 'next/link';
import type { BgpData } from '@/lib/server/bgp';
import { Badge, Card, Checks, Footnote, Hero, More, Muted, Note, Surface, Table, type Tone } from '../../ui';
import FilterList from './FilterList';
import { okOf, ToolLink, type ResultProps } from './shared';

function rpkiTone(status: string | null): Tone {
  return status === 'valid' ? 'good' : status === 'unknown' || status === null ? 'warn' : 'bad';
}

export function BgpResult({ data, t, common, locale }: ResultProps<BgpData>) {
  const b = t.bgp;
  if (data.kind === 'asn') {
    return (
      <>
        <Hero note={data.holder || undefined}>AS{data.asn}</Hero>
        <Checks
          items={[
            { ok: data.announced ? true : null, label: b.announced, value: data.announced ? [`IPv4 ${data.v4.length}`, `IPv6 ${data.v6.length}`].join(common.sep) : b.notAnnouncedAs },
            ...(data.upstreams !== null ? [{ label: b.neighbours, value: [`${b.upstreams} ${data.upstreams}`, `${b.downstreams} ${data.downstreams}`].join(common.sep) }] : []),
          ]}
        />
        {(data.v4.length > 0 || data.v6.length > 0) && (
          <Surface className="mt-3 py-5">
            <FilterList
              t={t}
              clearLabel={common.clear}
              items={[...data.v4, ...data.v6].map((prefix) => ({
                text: prefix,
                node: (
                  <Link href={`/${locale}/lookup/bgp?q=${encodeURIComponent(prefix.split('/')[0])}`}>
                    {prefix}
                  </Link>
                ),
              }))}
            />
          </Surface>
        )}
        <Footnote>{b.source}</Footnote>
      </>
    );
  }
  const first = data.addresses.at(0);
  const blocks = [...new Set(data.addresses.map((route) => (route.block ? `${route.block}${route.blockDescription ? ` (${route.blockDescription})` : ''}` : null)).filter(Boolean))];
  return (
    <>
      {first && <Hero note={first.origins[0] ? `AS${first.origins[0].asn} ${first.origins[0].holder}` : b.notAnnounced}>{first.prefix ?? first.ip}</Hero>}
      <Checks
        items={data.addresses.flatMap((route) => {
          const origin = route.origins[0];
          return [
            { label: <span className="font-mono">{route.ip}</span>, value: origin ? (
                <>
                  <ToolLink tool="bgp" q={`AS${origin.asn}`} /> {origin.holder}
                </>
              ) : b.notAnnounced },
            ...(origin ? [{ ok: okOf(rpkiTone(origin.rpki)), label: b.rpki, value: b.rpkiStatus[origin.rpki ?? 'unknown'] ?? origin.rpki }] : []),
          ];
        })}
      />
      <More label={b.origin}>
      <Card title={b.origin}>
        <Table
          columns={['IP', b.prefix, 'AS', b.rpki]}
          rows={data.addresses.flatMap((route) =>
            route.origins.length
              ? route.origins.map((origin, i) => [
                  i === 0 ? route.ip : '',
                  i === 0 ? (route.prefix ?? '') : '',
                  <span key="as">
                    <ToolLink tool="bgp" q={`AS${origin.asn}`} />
                    <span className="block text-xs text-muted-foreground">{origin.holder}</span>
                  </span>,
                  <Badge key="r" tone={rpkiTone(origin.rpki)}>
                    {b.rpkiStatus[origin.rpki ?? 'unknown'] ?? origin.rpki}
                  </Badge>,
                ])
              : [[route.ip, <Muted key="n">{b.notAnnounced}</Muted>, '', '']],
          )}
          mono={[0, 1]}
          stack
        />
        {blocks.length > 0 && (
          <Note>
            {b.block}: {blocks.join(', ')}
          </Note>
        )}
      </Card>
      </More>
      <Footnote>{b.source}</Footnote>
    </>
  );
}
