'use client';

import { useEffect, useRef, useState } from 'react';
import type { Dictionary } from '@/i18n/dictionaries';
import { useLocale } from '@/i18n/useLocale';
import { AGENTS } from '@/lib/agents';
import { percentile } from '@/lib/measurement';
import { average } from '@/lib/routeMap';
import type { PingData, RouteData } from '@/lib/server/measure';
import { ErrorBox, Footnote, More, Row, RunButton, Table } from '../../ui';
import { fetchTool } from '../tools';

type Common = Dictionary['common'];
type Sample = { at: string; data: PingData | RouteData };

export function Series({ host, family, common, onRoute }: { host: string; family: string; common: Common; onRoute: (route: RouteData) => void }) {
  const ja = useLocale() === 'ja';
  const [samples, setSamples] = useState<Sample[]>([]);
  const [running, setRunning] = useState(false);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  async function run(kind: 'ping' | 'route') {
    const id = ++generation.current;
    setRunning(true);
    setSamples([]);
    setFailed(false);
    const count = kind === 'ping' ? 10 : 3;
    for (let i = 0; i < count; i++) {
      if (i) await new Promise((resolve) => setTimeout(resolve, kind === 'ping' ? 3000 : 10000));
      if (generation.current !== id || document.hidden) break;
      const reply = await fetchTool(kind, host, { family });
      if (generation.current !== id) return;
      if (!reply.ok || reply.data.results.every((r) => r.error)) {
        setFailed(true);
        break;
      }
      if (reply.data.kind === 'route') onRoute(reply.data);
      const sample = { at: new Date(reply.receivedAt).toLocaleTimeString(ja ? 'ja' : 'en'), data: reply.data };
      setSamples((prev) => [...prev, sample]);
    }
    if (generation.current === id) setRunning(false);
  }
  const peak = Math.max(1, ...samples.flatMap(({ data }) => (data.kind === 'ping' ? data.results.map((r) => average(r.times) ?? 0) : [])));
  return (
    <More label={ja ? '連続 Ping・経路変化（MTR）' : 'Live ping and MTR changes'} aside={samples.length || undefined}>
      <Footnote>
        {ja
          ? 'Ping は最大10回、MTR は最大3回。中継点の無応答は転送失敗を意味しません。停止すると次の測定を中止します。'
          : 'Up to 10 ping rounds or 3 MTR reports. A silent hop can still forward traffic. Stop cancels future rounds.'}
      </Footnote>
      <div className="my-3 flex flex-wrap gap-2">
        {running ? (
          <RunButton
            onClick={() => {
              generation.current++;
              setRunning(false);
            }}
            label={ja ? '停止' : 'Stop'}
            running={false}
          />
        ) : (
          <>
            <RunButton onClick={() => run('ping')} label="Ping × 10" running={false} />
            <RunButton extra onClick={() => run('route')} label="MTR × 3" running={false} />
          </>
        )}
      </div>
      {failed && <ErrorBox message={ja ? '測定を続けられませんでした。' : 'Could not continue measuring.'} />}
      <div role="status">
        {running && (ja ? '測定中…' : 'Measuring…')} {samples.at(-1)?.at}
      </div>
      {samples.length > 0 &&
        AGENTS.map(({ region }) => {
          const pings = samples.map(({ data }) => (data.kind === 'ping' ? data.results.find((r) => r.region === region) : undefined));
          const times = pings.flatMap((r) => r?.times ?? []);
          const deltas = pings.flatMap((r) => r?.times?.slice(1).map((ms, i) => Math.abs(ms - r.times![i])) ?? []);
          const sent = pings.reduce((n, r) => n + (r?.sent ?? 0), 0);
          const routes = samples.map(({ data }) => (data.kind === 'route' ? data.results.find((r) => r.region === region) : undefined));
          return (
            <Row key={region} label={common.regions[region]}>
              {samples[0].data.kind === 'ping' ? (
                <>
                  <div className="flex h-12 items-end gap-1">
                    {pings.map((r, i) => {
                      const avg = average(r?.times);
                      const label = samples[i].at + ' · ' + (avg === null ? '—' : avg.toFixed(2) + ' ms');
                      return (
                        <span
                          key={i}
                          title={label}
                          className={`w-[9%] rounded-sm ${avg === null ? 'bg-warn' : 'bg-primary'}`}
                          style={{ height: avg === null ? 2 : Math.max(3, (100 * avg) / peak) + '%' }}
                        >
                          <span className="sr-only">{label}</span>
                        </span>
                      );
                    })}
                  </div>
                  <p className="mt-1 text-sm">
                    P95 {percentile(times, 0.95) ?? '—'} ms · {ja ? 'ジッター' : 'Jitter'} {average(deltas)?.toFixed(2) ?? '—'} ms · {times.length}/
                    {sent} · {ja ? '損失' : 'Loss'} {sent ? (100 * (1 - times.length / sent)).toFixed(1) + '%' : '—'}
                  </p>
                  <p className="break-all text-xs text-muted-foreground">
                    {[...new Set(pings.flatMap((r) => (r?.address ? [r.address] : [])))].join(' · ')}
                  </p>
                  <p className="break-words font-mono text-xs">{pings.map((r) => average(r?.times)?.toFixed(1) ?? '—').join(' / ')} ms</p>
                </>
              ) : (
                routes.map((r, i) => {
                  const previous = routes[i - 1];
                  const changes = r?.hubs?.filter((h) => h.host && previous?.hubs?.some((p) => p.hop === h.hop && p.host && p.host !== h.host));
                  const last = r?.hubs?.at(-1);
                  return (
                    <div key={i} className="break-all py-1 text-sm">
                      {samples[i].at} · {r?.error ?? (last && last.host === r?.address ? last.avg + ' ms · ' + last.loss + '%' : '—')}
                      <p className="font-mono text-xs text-muted-foreground">{r?.hubs?.map((h) => h.host ?? '?').join(' → ')}</p>
                      {changes?.map((h) => (
                        <div key={h.hop}>
                          #{h.hop} {previous?.hubs?.find((p) => p.hop === h.hop)?.host} → {h.host}
                        </div>
                      ))}
                    </div>
                  );
                })
              )}
            </Row>
          );
        })}
    </More>
  );
}

export function DualStack({ host, common }: { host: string; common: Common }) {
  const ja = useLocale() === 'ja';
  const [rows, setRows] = useState<(PingData | null)[]>([]);
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    setRows(
      await Promise.all(
        ['4', '6'].map(async (family) => {
          const res = await fetchTool('ping', host, { family });
          return res.ok ? res.data : null;
        }),
      ),
    );
    setBusy(false);
  }
  return (
    <More label={ja ? 'IPv4 と IPv6 の平均往復時間' : 'Mean RTT over IPv4 and IPv6'}>
      <RunButton extra onClick={run} running={busy && (ja ? '測定中' : 'Measuring')} label={ja ? '両方を測定' : 'Measure both'} />
      {!!rows.length && (
        <Table
          columns={['', 'IPv4', 'IPv6']}
          rows={AGENTS.map(({ region }) => [
            common.regions[region],
            ...rows.map((row) => {
              const r = row?.results.find((v) => v.region === region);
              const ms = average(r?.times);
              return r?.error ?? (ms === null ? '—' : ms.toFixed(2) + ' ms');
            }),
          ])}
          stack
        />
      )}
    </More>
  );
}
