'use client';

import { SaveResult } from '../lookup/SavedResults';
import { useState } from 'react';
import { useLocale } from '@/i18n/useLocale';
import { bestClockReading, clockSample } from '@/lib/measurement';
import type { Insights } from '@/lib/server/insights';
import { Footnote, Hero, More, pill, RunButton, Table } from '../ui';
import { useKept } from '../useKept';
import { deviceOffset } from './monitor';
import { MonitorState, pause, time, Trend, useMonitor } from './MonitorView';

type Reading = { data: Insights['clock']; start: number; end: number };
async function checkClock(signal: AbortSignal) {
  const readings: Reading[] = [];
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(22000)]);
  for (let i = 0; i < 3; i++) {
    const start = Date.now(),
      tick = performance.now();
    try {
      const res = await fetch('/api/insights?kind=clock', { cache: 'no-store', signal: timeout });
      if (!res.ok) break;
      const data: Insights['clock'] = await res.json();
      const end = Date.now();
      if (Math.abs(end - start - (performance.now() - tick)) > 10) continue;
      readings.push({ data, start, end });
      if (!data.sample) break;
    } catch {
      break;
    }
  }
  const reading = bestClockReading(readings) ?? readings[0];
  if (!reading) return { at: Date.now(), value: null, error: null, data: null, local: null };
  const { data, start, end } = reading;
  const local = clockSample(start, data.start, data.end, end);
  const estimate = deviceOffset(local, data.sample);
  return { at: end, value: estimate?.value ?? null, error: estimate?.uncertainty ?? null, data, local };
}

const ms = (v: number) => (v > 0 ? '+' : '') + v + ' ms';
export default function ClockTest() {
  const ja = useLocale() === 'ja';
  const [repeat, setRepeat] = useState(false);
  const [history, setHistory] = useKept<Awaited<ReturnType<typeof checkClock>>[]>('clock:history', []);
  const monitor = useMonitor();
  const latest = history.at(-1);
  const data = latest?.data;
  const local = latest?.local;
  const go = () =>
    monitor.run(async (signal) => {
      for (let i = 0; i < (repeat ? 10 : 1) && !signal.aborted; i++) {
        const tick = performance.now();
        const point = await checkClock(signal);
        if (signal.aborted) return;
        setHistory((previous) => [...previous.slice(-59), point]);
        if (!repeat || i === 9 || !point.data) break;
        await pause(30000 - (performance.now() - tick), signal);
      }
    });
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {[false, true].map((mode) => (
          <button
            key={String(mode)}
            className={pill(mode === repeat)}
            aria-pressed={mode === repeat}
            disabled={monitor.running}
            onClick={() => setRepeat(mode)}
          >
            {mode ? (ja ? '30 秒ごとに 10 回' : '10 times, 30 s apart') : ja ? '1 回' : 'Once'}
          </button>
        ))}
      </div>
      <div className="my-4 flex flex-wrap items-center gap-3">
        <RunButton
          running={false}
          onClick={monitor.running ? monitor.stop : go}
          label={monitor.running ? (ja ? '停止' : 'Stop') : ja ? '測定する' : 'Measure'}
        />
        <MonitorState phase={monitor.phase} />
      </div>
      {latest && (
        <>
          <Hero
            tone={latest.value === null ? 'neutral' : Math.abs(latest.value) <= latest.error! ? 'good' : 'warn'}
            note={
              <>
                {time(latest.at) +
                  ' · ' +
                  (latest.value === null
                    ? data?.conflict
                      ? ja
                        ? '基準の時計が一致しません'
                        : 'Reference clocks disagree'
                      : ja
                        ? '有効な応答が足りません。時間をおいて再測定してください。'
                        : 'Not enough valid replies. Try again later.'
                    : (ja ? '推定誤差' : 'Estimated uncertainty') + ' ±' + latest.error + ' ms')}
                {data?.server && <span className="block">{data.server}</span>}
              </>
            }
          >
            {latest.value === null
              ? ja
                ? '推定できません'
                : 'Unavailable'
              : Math.abs(latest.value) <= latest.error!
                ? ja
                  ? '通信遅延の範囲内（推定 ' + ms(latest.value) + '）'
                  : 'Within uncertainty (' + ms(latest.value) + ')'
                : ja
                  ? '約 ' + Math.abs(latest.value) + ' ms ' + (latest.value > 0 ? '進み' : '遅れ')
                  : Math.abs(latest.value) + ' ms ' + (latest.value > 0 ? 'ahead' : 'behind')}
          </Hero>
          {!monitor.running && latest.value !== null && <SaveResult tool="clock" data={{offsetMs:latest.value,errorMs:latest.error}}/>}
          {history.length > 1 && (
            <Trend title={ja ? '端末のずれ（＋は進み）' : 'Device offset (+ ahead)'} points={history} unit="ms" />
          )}
          {data && (
            <>
              <Table
                columns={[ja ? '比較先' : 'Clock', ja ? '時差' : 'Offset', 'RTT']}
                rows={[
                  [ja ? '端末 → 大阪' : 'Device → Osaka', local ? ms(local.offset) : '—', local ? local.delay + ' ms' : '—'],
                  ...data.peers.map(({ server, sample }) => [
                    <span key={server}>
                      {server}
                      <small className="block text-muted-foreground">
                        {sample ? 'Stratum ' + sample.stratum : ja ? '応答なし' : 'No reply'}
                      </small>
                    </span>,
                    sample ? ms(sample.offset) : '—',
                    sample ? sample.delay + ' ms' : '—',
                  ]),
                ]}
              />
              <Footnote>
                {ja
                  ? '表の時差は比較先の時計が進んでいるとプラスです。NTP の 2 行は大阪からの測定です。'
                  : 'Positive table offsets mean the remote clock is ahead. Both NTP rows are measured from Osaka.'}
              </Footnote>
            </>
          )}
          <More label={ja ? '測定履歴' : 'History'} aside={history.length}>
            <Table
              columns={[ja ? '端末時刻' : 'Time', ja ? '端末のずれ' : 'Device offset', ja ? '推定誤差' : 'Uncertainty']}
              rows={[...history]
                .reverse()
                .map((p) => [time(p.at), p.value === null ? '—' : ms(p.value), p.error === null ? '—' : '±' + p.error + ' ms'])}
            />
            <button className="py-3 text-sm text-primary" disabled={monitor.running} onClick={() => setHistory([])}>
              {ja ? '履歴を消去' : 'Clear history'}
            </button>
          </More>
        </>
      )}
      <Footnote>
        {ja
          ? '端末と大阪の往復を最大 3 回測り、最短の結果を使います。大阪はシンガポールと米国の NTP サーバーを参照します。NTP の結果は 15 秒間共有されます。'
          : 'The fastest of up to three round trips to Osaka is compared with NTP clocks in Singapore and the US. NTP results are shared for 15 seconds.'}
      </Footnote>
      <Footnote>
        {ja
          ? '端末の時計は変更しません。履歴はこのタブに最大 60 件保持し、再読み込みで消えます。連続測定中はこのページを表示したままにしてください。'
          : 'Your clock is unchanged. Up to 60 readings stay in this tab until reload. Keep this page visible during repeated checks.'}
      </Footnote>
    </>
  );
}
