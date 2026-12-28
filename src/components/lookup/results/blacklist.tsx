'use client';

import type { Dictionary } from '@/i18n/dictionaries';
import { fill, listText, withNote } from '@/i18n/text';
import type { BlacklistData } from '@/lib/server/dnsbl';
import { Badge, Card, Checks, Hero, Note, Table } from '../../ui';
import type { ResultProps } from './shared';

type ListResult = Extract<BlacklistData, { kind: 'ip' }>['ip']['results'][number];

function ListTable({ results, b, listLabel }: { results: ListResult[]; b: Dictionary['lookup']['blacklist']; listLabel: string }) {
  return (
    <Table
      columns={[listLabel, b.result, '']}
      nowrap={[1]}
      stack
      rows={results.map((r) => [
        <span key="l">
          {r.list}
          <span className="block font-mono text-xs text-muted-foreground">{r.zone}</span>
        </span>,
        <Badge key="b" tone={r.status === 'clean' ? 'good' : r.status === 'listed' ? 'bad' : 'neutral'}>
          {b[r.status]}
        </Badge>,
        r.status === 'listed' ? (
          <span key="r" className="break-all font-mono text-xs">
            {r.reason ?? r.codes.join(', ')}
          </span>
        ) : (
          ''
        ),
      ])}
    />
  );
}

export function BlacklistResult({ data, t, locale }: ResultProps<BlacklistData>) {
  const b = t.blacklist;
  const all = data.kind === 'ip' ? data.ip.results : [...data.domain.results, ...(data.ip?.results ?? [])];
  const listed = all.filter((r) => r.status === 'listed').map((r) => r.list);
  const unavailable = all.filter((r) => r.status === 'unavailable').length;
  return (
    <>
      <Hero tone={listed.length ? 'bad' : 'good'} unit={fill(b.ofLists, { count: all.length - unavailable })} note={listed.length ? listText(locale, listed) : b.summaryClean}>
        {listed.length}
      </Hero>
      <Checks
        items={[
          { ok: !listed.length, label: b.result, value: listed.length ? withNote(locale, fill(b.summaryListed, { count: listed.length }), listText(locale, listed)) : b.summaryClean },
          { label: b.checked, value: fill(b.checkedCount, { count: all.length - unavailable }) },
          ...(unavailable ? [{ label: b.unavailable, value: fill(b.checkedCount, { count: unavailable }) }] : []),
        ]}
      />
      <div className="mt-8">
        {data.kind === 'domain' && (
          <Card title={b.domainLists}>
            <ListTable results={data.domain.results} b={b} listLabel={t.cols.list} />
          </Card>
        )}
        {data.ip && (
          <Card title={fill(b.ipLists, { ip: data.ip.ip })}>
            <ListTable results={data.ip.results} b={b} listLabel={t.cols.list} />
            {unavailable > 0 && <Note>{b.note}</Note>}
          </Card>
        )}
      </div>
    </>
  );
}
