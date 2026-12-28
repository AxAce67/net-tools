'use client';

import type { PropagationData } from '@/lib/server/measure';
import { Checks, Hero, More, Surface } from '../../ui';
import Choice from './Choice';
import type { ResultProps } from './shared';

export function PropagationResult({ data, t, common }: ResultProps<PropagationData>) {
  const m = t.measure;
  const answered = data.results.filter((r) => !r.error);
  const same = answered.every((r) => (r.values ?? []).join('|') === (answered[0]?.values ?? []).join('|'));
  return (
    <>
      <Choice name="type" current={data.type === 'A' ? '' : data.type} options={['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT'].map((type) => ({ value: type === 'A' ? '' : type, label: type }))} />
      <Hero tone={!answered.length ? 'bad' : same ? 'good' : 'warn'} note={data.name}>{!answered.length ? m.failed : same ? m.sameShort : m.differsShort}</Hero>
      <Checks
        items={[
          ...data.results.map((r) => ({
            label: common.regions[r.region],
            value: r.error ? (t.errors[r.error] ?? m.failed) : r.values?.length ? <span className="block font-mono text-sm">{r.values.map((v) => <span key={v} className="block break-all">{v}</span>)}</span> : m.none,
          })),
          { ok: answered.length ? (same ? true : null) : false, label: m.verdict, value: same ? m.same : m.differs },
        ]}
      />
      <More label={m.howToRead}>
        <Surface className="py-4">
          <p className="text-sm text-muted-foreground">{m.propagationNote}</p>
        </Surface>
      </More>
    </>
  );
}
