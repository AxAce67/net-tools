'use client';

import { PathsPanel } from './Insights';

import Link from 'next/link';
import type { BgpData } from '@/lib/server/bgp';
import { rpkiTone } from '@/lib/verdicts';
import { Badge, Checks, type Check, Footnote, Hero, More, Muted, Note, Surface, Table } from '../../ui';
import FilterList from './FilterList';
import { ToolLink, type ResultProps } from './shared';

export function BgpResult({ data, t, common, locale }: ResultProps<BgpData>) {
  const b = t.bgp;
  if (data.kind === 'asn') {
    return (
      <>
        <Hero note={data.holder || undefined}>AS{data.asn}</Hero>
        <Checks
          items={[
            { ok: data.announced ? undefined : null, label: b.announced, value: data.announced ? [`IPv4 ${data.v4.length}`, `IPv6 ${data.v6.length}`].join(common.sep) : b.notAnnouncedAs },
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
        {data.via.length > 0 && (
          <More label={b.via} aside={data.via.length}>
            <Table columns={['AS', b.holder]} rows={data.via.map((as) => [<ToolLink key="a" tool="bgp" q={`AS${as.asn}`} />, as.holder ?? common.unknown])} nowrap={[0]} />
          </More>
        )}
        <Footnote>{b.source}</Footnote>
      </>
    );
  }
  const first = data.addresses.at(0);
  const blocks = [...new Set(data.addresses.map((route) => (route.block ? `${route.block}${route.blockDescription ? ` (${route.blockDescription})` : ''}` : null)).filter(Boolean))];
  return (
    <>
      {first && (
        <Hero note={first.origins[0] ? b.from : undefined}>
          {first.origins[0] ? (
            <>
              <ToolLink tool="bgp" q={`AS${first.origins[0].asn}`} /> {first.origins[0].holder}
            </>
          ) : (
            b.notAnnounced
          )}
        </Hero>
      )}
      <Checks
        items={data.addresses.flatMap((route): Check[] => {
          const origin = route.origins[0];
          const which = data.addresses.length > 1 ? ` ${route.ip}` : '';
          return origin
            ? [
                { ok: origin.rpki === 'valid' ? true : rpkiTone(origin.rpki) === 'bad' ? false : ('info' as const), label: `${b.rpki}${which}`, value: b.rpkiStatus[origin.rpki ?? 'unknown'] ?? origin.rpki },
                { label: `${b.prefix}${which}`, value: <span className="font-mono text-sm">{route.prefix}</span> },
              ]
            : [{ label: route.ip, value: b.notAnnounced }];
        })}
      />
      {data.addresses.filter(r=>r.announced).map(r=><PathsPanel ip={r.ip} key={r.ip}/>)}
      {data.addresses.map(r=><Link key={r.ip} className="my-2 block break-all text-sm" href={`/${locale}/rpki?q=${encodeURIComponent(r.ip)}`}>RPKI · {r.ip} →</Link>)}
      {data.addresses.map(r=>r.origins.flatMap(origin=>origin.roas.length?[<More key={r.ip+':'+origin.asn} label={'ROA · AS'+origin.asn+' · '+r.ip} aside={origin.roas.length}>
        <Table columns={['Origin',b.prefix,'maxLength',b.rpki]} rows={origin.roas.map(roa=>[roa.origin,roa.prefix,roa.max_length,roa.validity])} stack/>
      </More>]:[]))}
      <More label={b.origin}>
        <Table
          columns={['IP', b.prefix, 'AS', b.rpki]}
          rows={data.addresses.flatMap((route) =>
            route.origins.length
              ? route.origins.map((origin, i) => [
                  i === 0 ? route.ip : '',
                  i === 0 ? (route.prefix ?? '') : '',
                  <span key="as">
                    <ToolLink tool="bgp" q={`AS${origin.asn}`} />
                    <span className="block text-[13px] text-muted-foreground">{origin.holder}</span>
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
      </More>
      <Footnote>{b.source}</Footnote>
    </>
  );
}
