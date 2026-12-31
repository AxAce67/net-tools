'use client';
import { useState } from 'react';

// A single focus stop for the entire series, including hundreds of narrow bars.
export default function HistoryChart({
  label,
  points,
  tall = false,
}: {
  label: string;
  points: { at: string; value: string; color: string; height?: number }[];
  tall?: boolean;
}) {
  const [date, inspect] = useState('');
  if (!points.length) return null;
  const index = points.findIndex((p) => p.at === date);
  const current = points[index];
  const last = points.length - 1;
  return (
    <div className="relative my-2">
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={index < 0 ? last : index}
        aria-valuetext={(current ?? points[last]).value}
        className={
          'relative flex min-h-11 cursor-crosshair touch-pan-y select-none rounded-lg ' + (tall ? 'h-16 items-end' : 'items-center')
        }
        onPointerMove={(e) => {
          if (e.pointerType === 'touch' && !e.buttons) return;
          const box = e.currentTarget.getBoundingClientRect();
          inspect(points[Math.max(0, Math.min(last, Math.floor(((e.clientX - box.left) / box.width) * points.length)))].at);
        }}
        onPointerDown={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          inspect(points[Math.max(0, Math.min(last, Math.floor(((e.clientX - box.left) / box.width) * points.length)))].at);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse' && !e.currentTarget.matches(':focus-visible')) inspect('');
        }}
        onBlur={() => inspect('')}
        onFocus={(e) => {
          if (e.currentTarget.matches(':focus-visible')) inspect(points[last].at);
        }}
        onKeyDown={(e) => {
          const pos = index < 0 ? last : index;
          const next = (
            { ArrowLeft: pos - 1, ArrowDown: pos - 1, ArrowRight: pos + 1, ArrowUp: pos + 1, Home: 0, End: last } as Record<
              string,
              number
            >
          )[e.key];
          if (e.key === 'Escape') inspect('');
          if (next != null) {
            e.preventDefault();
            inspect(points[Math.max(0, Math.min(last, next))].at);
          }
        }}
      >
        {points.map((p, i) => (
          <span
            aria-hidden
            key={p.at}
            className={
              'min-w-0 flex-1 ' +
              (tall ? (points.length < 75 ? 'rounded-t-sm' : '') : points.length < 75 ? 'h-6 rounded-sm' : 'h-6') +
              ' ' +
              p.color +
              (i === index ? ' z-10 ring-2 ring-foreground' : '')
            }
            style={{ height: tall ? (p.height ?? 100) + '%' : undefined, marginInline: points.length < 75 ? '1px' : undefined }}
          />
        ))}
      </div>
      {current && (
        <div
          aria-hidden
          className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 w-max max-w-full -translate-x-1/2 rounded-xl bg-foreground px-3 py-2 text-center text-xs tabular-nums text-background shadow-md"
        >
          {current.value}
        </div>
      )}
    </div>
  );
}
