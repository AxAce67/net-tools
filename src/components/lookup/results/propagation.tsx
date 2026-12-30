'use client';

import { AGENTS } from '@/lib/agents';
import WorldMap from '../../WorldMap';
import { DNS_TYPES } from '@/lib/diagnostics';
import { propagationVerdict } from '@/lib/verdicts';
import type { PropagationData } from '@/lib/server/measure';
import { Checks, Hero, More } from '../../ui';
import { ttlText } from './shared';
import RegionStatusPanel from './RegionStatusPanel';
import Choice from './Choice';
import type { ResultProps } from './shared';
import World from './World';

export function PropagationResult({ data, t, common, locale }: ResultProps<PropagationData>) {
  const m = t.measure;
  const verdict = propagationVerdict(data.results, m);
  return (
    <>
      <Choice name="type" current={data.type === 'A' ? '' : data.type} options={DNS_TYPES.map((type) => ({ value: type === 'A' ? '' : type, label: type }))} />
      <Hero tone={verdict.tone} note={verdict.note}>{verdict.headline}</Hero>
      <Checks
        items={[
          ...data.results.map((r) => ({
            label: common.regions[r.region],
            value: r.error ? (t.errors[r.error] ?? m.failed) : r.values?.length ? (
              <>
                <span className="block font-mono text-sm">{r.values.map((v, i) => <span key={i} className="block break-all">{v}</span>)}</span>
                {r.ttl != null && <span className="text-[13px] text-muted-foreground">TTL {ttlText(r.ttl, locale)}</span>}
              </>
            ) : r.rcode ?? m.none,
          })),
        ]}
      />
      <More label={locale==='ja'?'DNS 伝播マップ':'DNS propagation map'}>
        <WorldMap points={AGENTS.map(a=>{
          const r=data.results.find(row=>row.region===a.region);
          const answer=r?.error ? common.unknown : r?.values?.[0] ?? r?.rcode ?? m.none;
          return {lat:a.lat,lon:a.lon,label:common.regions[a.region]+' · '+answer.slice(0,36)+(answer.length>36?'…':'')};
        })}/>
      </More>
      <RegionStatusPanel t={t} common={common} locale={locale} />
      <World kind="dns" host={data.name} extra={{ type: data.type }} t={t} locale={locale} />
      <More label={m.howToRead}>
        <p className="text-[15px]">{m.propagationNote}</p>
      </More>
    </>
  );
}
