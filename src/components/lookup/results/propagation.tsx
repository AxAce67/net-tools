'use client';

import type { PropagationData } from '@/lib/server/measure';
import { Checks, Hero, More } from '../../ui';
import Choice from './Choice';
import type { ResultProps } from './shared';
import World from './World';

export function PropagationResult({ data, t, common, locale }: ResultProps<PropagationData>) {
  const m = t.measure;
  const answered = data.results.filter((r) => !r.error);
  const same = answered.every((r) => (r.values ?? []).join('|') === (answered[0]?.values ?? []).join('|'));
  return (
    <>
      <Choice name="type" current={data.type === 'A' ? '' : data.type} options={['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT'].map((type) => ({ value: type === 'A' ? '' : type, label: type }))} />
      <Hero tone={!answered.length ? 'warn' : same ? 'good' : 'warn'} note={!answered.length ? undefined : !same ? m.differsNote : answered.length < data.results.length ? undefined : m.sameNote}>{!answered.length ? m.failed : !same ? m.differs : answered.length < data.results.length ? m.sameMeasured : m.same}</Hero>
      <Checks
        items={[
          ...data.results.map((r) => ({
            label: common.regions[r.region],
            value: r.error ? (t.errors[r.error] ?? m.failed) : r.values?.length ? <span className="block font-mono text-sm">{r.values.map((v) => <span key={v} className="block break-all">{v}</span>)}</span> : m.none,
          })),
        ]}
      />
      <World kind="dns" host={data.name} extra={{ type: data.type }} t={t} locale={locale} />
      <More label={m.howToRead}>
        <p className="text-[15px]">{m.propagationNote}</p>
      </More>
    </>
  );
}
