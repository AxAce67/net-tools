'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale } from '@/i18n/useLocale';
import { Surface } from '../ui';
import type { Point } from './monitor';

export function useMonitor() {
  const active = useRef<AbortController | null>(null);
  const [phase, setPhase] = useState<'idle' | 'running' | 'stopped' | 'done' | 'hidden' | 'failed'>('idle');
  function stop(reason: 'stopped' | 'hidden' = 'stopped') {
    if (!active.current) return;
    active.current.abort();
    active.current = null;
    setPhase(reason);
  }
  useEffect(() => {
    const visibility = () => {
      if (document.hidden) stop('hidden');
    };
    document.addEventListener('visibilitychange', visibility);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      active.current?.abort();
      active.current = null;
    };
  }, []);
  async function run(task: (signal: AbortSignal) => Promise<void>) {
    if (active.current) return;
    const control = new AbortController();
    active.current = control;
    setPhase('running');
    try {
      await task(control.signal);
      if (!control.signal.aborted) setPhase('done');
    } catch {
      if (!control.signal.aborted) setPhase('failed');
    } finally {
      if (active.current === control) {
        control.abort();
        active.current = null;
      }
    }
  }
  return { run, stop: () => stop(), phase, running: phase === 'running' };
}

export function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, Math.max(0, ms));
    signal.addEventListener('abort', finish, { once: true });
  });
}

export function MonitorState({ phase }: { phase: ReturnType<typeof useMonitor>['phase'] }) {
  const ja = useLocale() === 'ja';
  return (
    <span role="status" className="text-sm text-muted-foreground">
      {
        {
          idle: '',
          running: ja ? '測定中' : 'Measuring',
          done: ja ? '測定完了' : 'Complete',
          stopped: ja ? '停止しました' : 'Stopped',
          hidden: ja ? 'ページが非表示になったため停止しました' : 'Stopped when the page was hidden',
          failed: ja ? '測定できませんでした。もう一度お試しください。' : 'Measurement failed. Try again.',
        }[phase]
      }
    </span>
  );
}

export function time(at: number) {
  return new Date(at).toLocaleTimeString([], { hour12: false });
}

export function Trend({ title, points, unit }: { title: string; points: Point[]; unit: string }) {
  const ja = useLocale() === 'ja';
  const values = points.flatMap((p) => (p.value === null ? [] : [p.value]));
  const high = Math.max(1, ...values),
    low = Math.min(0, ...values);
  const first = points[0]?.at ?? 0,
    last = points.at(-1)?.at ?? first;
  const ordered = points.every((p, i) => !i || p.at > points[i - 1].at);
  const x = (at: number, i: number) =>
    4 + 492 * (ordered ? (at - first) / Math.max(1, last - first) : i / Math.max(1, points.length - 1));
  const y = (v: number) => 7 + (76 * (high - v)) / (high - low);
  const path = points
    .map(({ at, value }, i) => (value === null ? '' : (points[i - 1]?.value == null ? 'M' : 'L') + x(at, i) + ' ' + y(value)))
    .join(' ');
  return (
    <Surface className="my-3 py-4">
      <div className="flex justify-between gap-2 text-sm">
        <h2 className="font-semibold">{title}</h2>
        <span className="tabular-nums">
          {values.length ? Math.min(...values).toFixed(1) + ' – ' + Math.max(...values).toFixed(1) + ' ' + unit : '—'}
        </span>
      </div>
      <svg className="my-2 h-24 w-full text-primary" viewBox="0 0 500 94" preserveAspectRatio="none" aria-hidden>
        <path d={'M0 7H500 M0 ' + y(0) + 'H500'} stroke="currentColor" opacity=".25" />
        <path d={path} stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" fill="none" />
        {points.map(({ at, value }, i) =>
          value === null ? (
            <path key={i} d={'M' + x(at, i) + ' 80v10'} stroke="currentColor" strokeWidth="3" className="text-bad" />
          ) : (
            <circle key={i} cx={x(at, i)} cy={y(value)} r={points.length > 80 ? 1.5 : 3} fill="currentColor" />
          ),
        )}
      </svg>
      <div className="flex justify-between text-xs tabular-nums text-muted-foreground">
        <span>{time(first)}</span>
        {values.length < points.length && (
          <span className="text-bad">
            {ja ? '欠測' : 'Missing'} {points.length - values.length}
          </span>
        )}
        <span>{time(last)}</span>
      </div>
    </Surface>
  );
}
