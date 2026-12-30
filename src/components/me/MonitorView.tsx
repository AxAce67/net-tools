'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale } from '@/i18n/useLocale';
import { Surface } from '../ui';
import { samplePositions, closestSample, type Point } from './monitor';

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
  if(at>1e12)return new Date(at).toLocaleString([], {month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"});return new Date(at).toLocaleTimeString([], { hour12: false });
}

export function Trend({ title, points, unit }: { title: string; points: Point[]; unit: string }) {
  const ja = useLocale() === 'ja';
  const values = points.flatMap((p) => (p.value === null ? [] : [p.value]));
  const high = Math.max(1, ...values),
    low = Math.min(0, ...values);
  const first = points[0]?.at ?? 0,
    last = points.at(-1)?.at ?? first;
  const [selection, setSelection] = useState<number | null>(null);
  const positions = samplePositions(points);
  const x = (index: number) => 5 + 490 * positions[index];
  const selected = points.findIndex((point) => point.at === selection);
  const index = selected < 0 ? points.length - 1 : selected;
  const current = points[index];
  if (!current) return null;
  const reading =
    time(current.at) + ' · ' + (current.value === null ? (ja ? '欠測' : 'Missing') : current.value.toFixed(1) + ' ' + unit);
  function inspect(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const position = (((event.clientX - rect.left) * 500) / rect.width - 5) / 490;
    setSelection(points[closestSample(positions, position)].at);
  }
  const y = (v: number) => 7 + (76 * (high - v)) / (high - low);
  const path = points
    .map(({ value }, i) => (value === null ? '' : (points[i - 1]?.value == null ? 'M' : 'L') + x(i) + ' ' + y(value)))
    .join(' ');
  return (
    <Surface className="my-3 py-4">
      <div className="flex justify-between gap-2 text-sm">
        <h2 className="font-semibold">{title}</h2>
        <span className="tabular-nums">
          {values.length ? Math.min(...values).toFixed(1) + ' – ' + Math.max(...values).toFixed(1) + ' ' + unit : '—'}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 text-[13px] tabular-nums">
        <span className={current.value === null ? 'text-bad' : 'text-primary'}>{reading}</span>
        <button
          type="button"
          className="min-h-8 text-primary disabled:cursor-default disabled:text-muted-foreground"
          disabled={selected === -1}
          onClick={() => setSelection(null)}
        >
          {selected === -1 ? (ja ? '最新' : 'Latest') : ja ? '最新に戻る' : 'Show latest'}
        </button>
      </div>
      <div
        role="slider"
        tabIndex={0}
        aria-label={title}
        aria-valuemin={1}
        aria-valuemax={points.length}
        aria-valuenow={index + 1}
        aria-valuetext={reading}
        className="relative my-1 h-28 cursor-crosshair touch-pan-y select-none rounded-lg text-primary"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          inspect(e);
        }}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' || e.buttons) inspect(e);
        }}
        onKeyDown={(e) => {
          const targets: Record<string, number> = {
            ArrowLeft: index - 1,
            ArrowDown: index - 1,
            ArrowRight: index + 1,
            ArrowUp: index + 1,
            Home: 0,
            End: points.length - 1,
          };
          if (e.key === 'Escape') setSelection(null);
          if (!Object.hasOwn(targets, e.key)) return;
          e.preventDefault();
          setSelection(points[Math.max(0, Math.min(points.length - 1, targets[e.key]))].at);
        }}
      >
        <svg className="h-full w-full" viewBox="0 0 500 94" preserveAspectRatio="none" aria-hidden>
          <path d={'M0 7H500 M0 ' + y(0) + 'H500'} stroke="currentColor" opacity=".25" />
          <path d={path} stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" fill="none" />
          {points.map(({ value }, i) =>
            value === null ? (
              <path key={i} d={'M' + x(i) + ' 80v10'} stroke="currentColor" strokeWidth="3" className="text-bad" />
            ) : (
              points.length<=240 && <circle key={i} cx={x(i)} cy={y(value)} r={points.length > 80 ? 1.5 : 3} fill="currentColor" />
            ),
          )}
          <path d={'M' + x(index) + ' 3V91'} stroke="currentColor" opacity=".55" strokeDasharray="3 3" />
        </svg>
        <span
          aria-hidden
          className={
            'pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card ' +
            (current.value === null ? 'bg-bad' : 'bg-primary')
          }
          style={{ left: x(index) / 5 + '%', top: ((current.value === null ? 85 : y(current.value)) / 94) * 100 + '%' }}
        />
      </div>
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
