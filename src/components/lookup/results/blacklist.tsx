'use client';

import type { Dictionary } from '@/i18n/dictionaries';
import { fill, listText } from '@/i18n/text';
import type { BlacklistData } from '@/lib/server/dnsbl';
import { Badge, Card, Hero, Note, Surface } from '../../ui';
import type { ResultProps } from './shared';

type ListResult = Extract<BlacklistData, { kind: 'ip' }>['ip']['results'][number];

const ORDER = { listed: 0, clean: 1, unavailable: 2 };

/** One line per list, those that have it first. */
function Lists({ results, b }: { results: ListResult[]; b: Dictionary['lookup']['blacklist'] }) {
  return (
    <Surface>
      <ul className="divide-y divide-border">
        {[...results].sort((x, y) => ORDER[x.status] - ORDER[y.status]).map((r) => (
          <li key={r.zone} className="flex items-center justify-between gap-4 py-2.5">
            <span className="min-w-0">
              <span className="block text-[15px]">{r.list}</span>
              <span className="block break-all text-[13px] text-muted-foreground">{r.status === 'listed' ? (r.reason ?? r.codes.join(', ')) : r.zone}</span>
            </span>
            <Badge tone={r.status === 'clean' ? 'good' : r.status === 'listed' ? 'bad' : 'neutral'}>{b[r.status]}</Badge>
          </li>
        ))}
      </ul>
    </Surface>
  );
}

export function BlacklistResult({ data, t, locale }: ResultProps<BlacklistData>) {
  const b = t.blacklist;
  const all = data.kind === 'ip' ? data.ip.results : [...data.domain.results, ...(data.ip?.results ?? [])];
  const listed = all.filter((r) => r.status === 'listed').map((r) => r.list);
  const unavailable = all.filter((r) => r.status === 'unavailable').length;
  return (
    <>
      <Hero tone={listed.length ? 'bad' : unavailable ? 'neutral' : 'good'} note={listed.length ? listText(locale, listed) : fill(b.checked, { count: all.length - unavailable })}>
        {listed.length ? fill(b.summaryListed, { count: listed.length }) : all.length > unavailable ? b.summaryClean : b.unavailable}
      </Hero>
      <div className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-sm tabular-nums">
        <span>{b.listed} {listed.length}</span>
        <span>{b.clean} {all.length - unavailable - listed.length}</span>
        <span>{b.unavailable} {unavailable}</span>
      </div>
      <div className="mt-5">
        {data.kind === 'domain' && (
          <Card title={b.domainLists}>
            <Lists results={data.domain.results} b={b} />
          </Card>
        )}
        {data.ip && (
          <Card title={fill(b.ipLists, { ip: data.ip.ip })}>
            <Lists results={data.ip.results} b={b} />
          </Card>
        )}
        {unavailable > 0 && <Note>{b.note}</Note>}
      </div>
    </>
  );
}
