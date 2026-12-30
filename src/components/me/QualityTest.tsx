'use client';

import {useKept} from '../useKept'
import { SaveResult } from '../lookup/SavedResults';
import { useState } from 'react';
import { useLocale } from '@/i18n/useLocale';
import { AGENTS, agentOf, type Region } from '@/lib/agents';
import { Footnote, More, pill, RunButton, Surface, Table } from '../ui';
import { packetLoss } from './net';
import { interruptions, samplesCsv, summarize, type Point } from './monitor';
import { MonitorState, pause, time, Trend, useMonitor } from './MonitorView';

async function roundTrip(base: string, signal: AbortSignal) {
  const start = performance.now();
  try {
    const res = await fetch(base + '/ping?n=' + Math.random(), {
      cache: 'no-store',
      signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
    });
    return res.status === 204 ? performance.now() - start : null;
  } catch {
    return null;
  }
}

function format(n: number | null, unit = 'ms') {
  return n === null ? '—' : n.toFixed(1) + ' ' + unit;
}

export default function QualityTest({ regions }: { regions: Record<Region, string> }) {
  const ja = useLocale() === 'ja';
  const monitor = useMonitor();
  const [preferred]=useKept<Region>('default:region','jp');const [override,setRegion]=useState<Region|null>(null);const region=override??preferred;
  const [minutes, setMinutes] = useState(1);
  const [points, setPoints] = useState<Point[]>([]);
  const [loss, setLoss] = useState<Point[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const stats = summarize(points);
  const events = interruptions(points);
  const [recent, zoom] = useState(false);
  const startIndex = recent ? Math.max(0, points.length - 60) : 0;
  const [limit, setLimit] = useState(60);
  const valid = loss.flatMap((p) => (p.value === null ? [] : [p.value]));
  const average = valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null;
  function reset() {
    setPoints([]);
    setLoss([]);
    setElapsed(0);
    zoom(false);
    setLimit(60);
  }
  const go = () =>
    monitor.run(async (signal) => {
      reset();
      const base = agentOf(region).publicUrl;
      await roundTrip(base, signal);
      const start = performance.now();
      const duration = minutes * 60000;
      const remaining = () => duration - (performance.now() - start);
      async function collect(interval: number, probe: () => Promise<number | null>, save: (point: Point) => void) {
        while (!signal.aborted && remaining() > interval / 2) {
          const tick = performance.now(),
            at = Date.now();
          const value = await probe();
          if (signal.aborted) return;
          if (remaining() <= 0 && value === null) return;
          save({ at, value });
          await pause(Math.min(remaining(), interval - (performance.now() - tick)), signal);
        }
      }
      await Promise.all([
        collect(
          2000,
          () => roundTrip(base, AbortSignal.any([signal, AbortSignal.timeout(Math.max(1, Math.ceil(remaining())))])),
          (p) => setPoints((old) => [...old, p]),
        ),
        collect(
          30000,
          () =>
            packetLoss(
              100,
              10,
              AbortSignal.any([signal, AbortSignal.timeout(Math.max(1, Math.min(20000, Math.ceil(remaining()))))]),
            ).catch(() => null),
          (p) => setLoss((old) => [...old, p]),
        ),
        (async () => {
          while (!signal.aborted && remaining() > 0) {
            setElapsed(Math.floor((performance.now() - start) / 1000));
            await pause(Math.min(remaining(), 1000), signal);
          }
          if (!signal.aborted) setElapsed(minutes * 60);
        })(),
      ]);
    });
  const labels = ja
    ? ['遅延の中央値', 'ジッター', '遅延の 95% 点', 'パケット損失']
    : ['Median latency', 'Jitter', '95th percentile', 'Packet loss'];
  const metrics = [format(stats.median), format(stats.jitter), format(stats.p95), format(average, '%')];
  return (
    <>
      <fieldset disabled={monitor.running} className="mb-3 flex flex-wrap gap-2">
        <legend className="mb-1 text-sm text-muted-foreground">{ja ? '遅延の測定先' : 'Latency region'}</legend>
        {AGENTS.map((a) => (
          <button
            key={a.region}
            aria-pressed={region === a.region}
            className={pill(region === a.region)}
            onClick={() => {
              if (region !== a.region) {
                reset();
                setRegion(a.region);
              }
            }}
          >
            {regions[a.region]}
          </button>
        ))}
      </fieldset>
      <fieldset disabled={monitor.running} className="flex flex-wrap gap-2">
        <legend className="mb-1 text-sm text-muted-foreground">{ja ? '測定時間' : 'Duration'}</legend>
        {[1, 5, 15, 30, 60].map((n) => (
          <button
            key={n}
            className={pill(minutes === n)}
            aria-pressed={minutes === n}
            onClick={() => {
              if (minutes !== n) {
                reset();
                setMinutes(n);
              }
            }}
          >
            {n}
            {ja ? ' 分' : ' min'}
          </button>
        ))}
      </fieldset>
      <div className="my-4 flex flex-wrap items-center gap-3">
        <RunButton
          running={false}
          onClick={monitor.running ? monitor.stop : go}
          label={monitor.running ? (ja ? '停止' : 'Stop') : ja ? '測定する' : 'Start'}
        />
        {(monitor.running || points.length > 0 || monitor.phase === 'hidden' || monitor.phase === 'failed') && (
          <>
            <MonitorState phase={monitor.phase} />
            <span className="text-sm tabular-nums">
              {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')} / {minutes}:00
            </span>
          </>
        )}
      </div>
      {monitor.running && (
        <progress
          aria-label={ja ? '測定時間' : 'Elapsed time'}
          className="mb-3 h-2 w-full accent-primary"
          max={minutes * 60}
          value={elapsed}
        />
      )}
      {(points.length > 0 || loss.length > 0) && (
        <>
          <Surface className="py-5">
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {metrics.map((m, i) => (
                <div key={i}>
                  <dt className="text-sm text-muted-foreground">{labels[i]}</dt>
                  <dd className="mt-1 text-xl font-semibold tabular-nums">{m}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span>
                {regions[region]} · HTTPS {points.length - stats.failed}/{points.length} {ja ? '成功' : 'successful'}
              </span>
              {!!loss.length && (
                <span>
                  WebRTC {valid.length}/{loss.length} {ja ? '成功' : 'completed'}
                </span>
              )}
            </div>
          </Surface>
          {!monitor.running && (
            <SaveResult
              tool="quality"
              query={region}
              data={{
                median: stats.median,
                jitter: stats.jitter,
                p95: stats.p95,
                loss: average,
                samples: points.length,
                failed: stats.failed,
                interruptions: events.length,
                elapsedSeconds: elapsed,
              }}
            />
          )}
          {!!points.length && (
            <div className="my-3 flex flex-wrap items-center justify-between gap-2 px-1 text-sm">
              <span>
                {ja ? 'HTTPS 応答成功率 ' : 'HTTPS success '}
                {((100 * (points.length - stats.failed)) / points.length).toFixed(2)}% · {ja ? '応答途絶 ' : 'Gaps '}
                {events.length}
              </span>
              {!monitor.running && (
                <a
                  className={pill(false)}
                  download={'quality-' + region + '.csv'}
                  href={'data:text/csv;charset=utf-8,' + encodeURIComponent(samplesCsv(points, loss))}
                >
                  {ja ? 'CSV を保存' : 'Download CSV'}
                </a>
              )}
            </div>
          )}
          {!!events.length && (
            <More label={ja ? '応答が途切れた区間' : 'HTTPS interruptions'} aside={events.length}>
              <Table
                columns={ja ? ['最初の失敗', '次の成功', '連続失敗'] : ['First failure', 'Next success', 'Failures']}
                rows={events
                  .slice(-60)
                  .reverse()
                  .map((e) => [time(e.start), e.recovered === null ? '—' : time(e.recovered), e.failures])}
              />
              <Footnote>
                {ja
                  ? '直近 60 件まで表示。測定先が応答しない場合も含み、端末の切断を断定するものではありません。'
                  : 'Last 60 gaps. A missed HTTPS response may also reflect a server issue.'}
              </Footnote>
            </More>
          )}
          {points.length > 60 && (
            <div className="mt-3 flex gap-2">
              {[false, true].map((v) => (
                <button key={String(v)} className={pill(v === recent)} aria-pressed={v === recent} onClick={() => zoom(v)}>
                  {v ? (ja ? '直近 60 回' : 'Last 60 samples') : ja ? '全期間' : 'All samples'}
                </button>
              ))}
            </div>
          )}
          {!!points.length && <Trend title={ja ? '往復時間' : 'Round trip'} points={points.slice(startIndex)} unit="ms" />}
          {points.length > 1 && (
            <Trend
              title={ja ? '前回との遅延差（絶対値）' : 'Absolute delay change'}
              points={stats.changes.slice(startIndex + 1)}
              unit="ms"
            />
          )}
          {!!loss.length &&
            (valid.length ? (
              <Trend
                title={labels[3] + ' · WebRTC'}
                points={recent ? loss.filter((p) => p.at >= (points[startIndex]?.at ?? 0)) : loss}
                unit="%"
              />
            ) : (
              <Footnote>
                {ja
                  ? 'WebRTC の損失率は測定できませんでした。中継への接続やブラウザの設定を確認してください。'
                  : 'Packet loss unavailable. Check relay connectivity and browser settings.'}
              </Footnote>
            ))}
          <More label={ja ? '測定履歴' : 'Samples'}>
            <Table
              columns={[ja ? '時刻' : 'Time', 'HTTPS', ja ? '遅延差' : 'Change']}
              rows={points
                .slice(-limit)
                .map((p, i) => [time(p.at), format(p.value), format(stats.changes[Math.max(0, points.length - limit) + i].value)])
                .reverse()}
            />
            {points.length > limit && (
              <button className={pill(false, true)} onClick={() => setLimit(limit + 60)}>
                {ja ? 'さらに表示' : 'Show more'}
              </button>
            )}
            <Table columns={[ja ? '時刻' : 'Time', 'WebRTC']} rows={loss.map((p) => [time(p.at), format(p.value, '%')]).reverse()} />
          </More>
        </>
      )}
      <Footnote>
        {ja
          ? 'ページを表示したまま測定してください。最初の接続後、2 秒ごとに HTTPS の往復時間を測ります。ジッターは連続して成功した測定の差の絶対値を平均したものです。'
          : 'Keep this page visible. After warm-up, HTTPS round trips run every 2 seconds. Jitter is the mean absolute change between consecutive successful samples.'}
      </Footnote>
      <Footnote>
        {ja
          ? '損失率は別経路で、30 秒ごとに Cloudflare の中継を通る WebRTC で 100 個ずつ送って測ります。欠測は平均から除外します。'
          : 'Loss is measured separately with 100 WebRTC packets via a Cloudflare relay every 30 seconds. Missing readings are excluded from averages.'}
      </Footnote>
    </>
  );
}
