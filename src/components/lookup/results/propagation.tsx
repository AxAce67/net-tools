'use client';

import { useKept } from '../../useKept';
import { recordValue } from '@/lib/comparisons';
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
  const [expected, setExpected] = useKept(`expected:${data.name}:${data.type}`, '');
  const target = recordValue(data.type, expected);
  const ja = locale === 'ja';
  const m = t.measure;
  const verdict = propagationVerdict(data.results, m);
  return (
    <>
      <Choice name="type" current={data.type === 'A' ? '' : data.type} options={DNS_TYPES.map((type) => ({ value: type === 'A' ? '' : type, label: type }))} />
      <Hero tone={verdict.tone} note={verdict.note}>{verdict.headline}</Hero>
      <label className="my-3 block text-sm">
        {ja ? `期待する ${data.type} の値（任意・1 件）` : `Expected ${data.type} value (optional, one record)`}
        <input value={expected} onChange={(e) => setExpected(e.target.value)} autoComplete="off" spellCheck={false}
          className="mt-1.5 block h-11 w-full rounded-2xl border border-border bg-card px-4 text-base" />
      </label>
      {expected.trim() && !target && <p className="mb-2 text-sm text-warn">{ja ? 'レコード形式を確認してください。' : 'Check the record format.'}</p>}
      <Checks
        items={[
          ...data.results.map((r) => ({
            label: <>{common.regions[r.region]}{target && <span className="block text-sm text-muted-foreground">
              {r.error || !r.values ? common.unknown
                : r.values?.some((v) => recordValue(data.type, v) === target) ? ja ? '期待値あり' : 'Expected value found'
                : ja ? '期待値なし' : 'Expected value absent'}
            </span>}</>,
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
      <More label={m.howToRead}>
        <p className="text-[15px]">{m.propagationNote}</p>
      </More>
      <World kind="dns" host={data.name} extra={{ type: data.type }} t={t} locale={locale} />
      <RegionStatusPanel t={t} common={common} locale={locale} />
    </>
  );
}
