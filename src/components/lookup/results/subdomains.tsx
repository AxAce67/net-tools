'use client';

import { fill } from '@/i18n/text';
import type { SubdomainsData } from '@/lib/server/subdomains';
import { Footnote, Hero, Surface } from '../../ui';
import FilterList from './FilterList';
import { ToolLink, type ResultProps } from './shared';

export function SubdomainsResult({ data, t, common }: ResultProps<SubdomainsData>) {
  const x = t.subdomains;
  return (
    <>
      <Hero note={data.total > data.names.length ? fill(t.shownOf, { shown: data.names.length, total: data.total }) : undefined}>{data.total ? fill(x.found, { count: data.total }) : x.none}</Hero>
      {data.names.length > 0 && (
        <Surface className="py-5">
          <FilterList
            t={t}
            clearLabel={common.clear}
            items={data.names.map((name) => ({ text: name, node: name.startsWith('*.') ? name : <ToolLink tool="check" q={name} /> }))}
            wide
          />
        </Surface>
      )}
      <Footnote>
        {x.note} {!data.complete && `${x.incomplete} `}{x.source}: {data.source}
      </Footnote>
    </>
  );
}
