'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { cn } from 'cn';
import { ArrowLeft, Check as CheckIcon, ChevronDown, CircleAlert, CircleCheck, CircleX, Copy, LoaderCircle, X, type LucideIcon } from 'lucide-react';
import { useLocale } from '@/i18n/useLocale';
import { Badge as BadgeBase } from './shadcn/badge';
import { Button } from './shadcn/button';
import { Card as CardBase } from './shadcn/card';

// Building blocks shared by every page, on top of shadcn/ui: headed cards,
// key/value rows, tables, lists of findings.

export type Tone = 'good' | 'warn' | 'bad' | 'neutral';

const TONE: Record<Tone, string> = {
  good: 'bg-good-soft text-good',
  warn: 'bg-warn-soft text-warn',
  bad: 'bg-bad-soft text-bad',
  neutral: 'bg-muted text-muted-foreground',
};

const InCard = createContext(false);

/** The white card things sit on. Inside another card it adds nothing, so a list or table may stand alone or under a heading. */
export function Surface({ children, className }: { children: ReactNode; className?: string }) {
  if (useContext(InCard)) return children;
  return (
    <CardBase className={cn('block rounded-3xl border-0 px-5 py-2 shadow-none sm:px-6', className)}>
      <InCard value={true}>{children}</InCard>
    </CardBase>
  );
}

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <BadgeBase className={TONE[tone]}>{children}</BadgeBase>;
}

/** A sentence whose verdict matters: problems in bold. */
export function Status({ ok, children }: { ok: boolean | null; children: ReactNode }) {
  return <span className={ok === false ? 'font-semibold' : ok === null ? 'font-medium' : ''}>{children}</span>;
}

/** A headed section. */
export function Card({ title, aside, children }: { title?: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-8 first:mt-0">
      {title && (
        <header className="mb-2.5 flex items-center justify-between gap-3 px-1">
          <h2 className="text-base font-semibold">{title}</h2>
          {aside && <div className="flex items-center gap-2 text-xs text-muted-foreground">{aside}</div>}
        </header>
      )}
      <Surface>{children}</Surface>
    </section>
  );
}

/** One label/value line. */
export function Row({ label, children, mono = false }: { label: ReactNode; children: ReactNode; mono?: boolean }) {
  return (
    <div className="grid gap-x-6 gap-y-0.5 border-b border-border py-2 last:border-b-0 sm:grid-cols-[12rem_1fr]">
      <div className="text-[13px] text-muted-foreground">{label}</div>
      <div className={`min-w-0 break-words text-sm ${mono ? 'font-mono text-[13px]' : ''}`}>{children}</div>
    </div>
  );
}

/**
 * A data table. `columns` are header labels; cells are given row by row.
 * With `stack`, a phone shows each row as label/value lines instead of columns
 * (for tables whose cells hold long names or addresses).
 */
export function Table({ columns, rows, mono = [], nowrap = [], stack = false }: { columns: ReactNode[]; rows: ReactNode[][]; mono?: number[]; nowrap?: number[]; stack?: boolean }) {
  const inCard = useContext(InCard);
  if (!inCard) {
    return (
      <Surface>
        <Table columns={columns} rows={rows} mono={mono} nowrap={nowrap} stack={stack} />
      </Surface>
    );
  }
  if (stack) {
    return (
      <>
        <div className="hidden sm:block">
          <Table columns={columns} rows={rows} mono={mono} nowrap={nowrap} />
        </div>
        <ul className="text-sm sm:hidden">
          {rows.map((cells, r) => (
            <li key={r} className="space-y-1 border-b border-border py-3 last:border-b-0">
              {cells.map((cell, c) =>
                cell === '' || cell === null || cell === undefined ? null : (
                  <div key={c}>
                    {c > 0 && columns[c] && <span className="block text-xs text-muted-foreground">{columns[c]}</span>}
                    <span className={`block min-w-0 break-words ${c === 0 ? 'font-semibold' : ''} ${mono.includes(c) ? 'break-all font-mono text-[13px]' : ''}`}>{cell}</span>
                  </div>
                ),
              )}
            </li>
          ))}
        </ul>
      </>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-left">
            {columns.map((column, i) => (
              <th key={i} className="whitespace-nowrap py-2 pr-6 text-xs font-normal text-muted-foreground last:pr-0">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, r) => (
            <tr key={r} className="border-b border-border align-top last:border-b-0">
              {cells.map((cell, c) => (
                <td key={c} className={`py-2 pr-6 last:pr-0 ${mono.includes(c) ? 'break-all font-mono text-[13px]' : ''} ${nowrap.includes(c) ? 'w-px whitespace-nowrap' : ''}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <div className="mt-2 text-xs text-muted-foreground">{children}</div>;
}

export function CopyButton({ text, labels }: { text: string | (() => string); labels: { copy: string; copied: string } }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(typeof text === 'string' ? text : text()).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      className="-my-1.5 inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-accent"
    >
      {copied ? <CheckIcon aria-hidden className="size-3.5" /> : <Copy aria-hidden className="size-3.5" />}
      {copied ? labels.copied : labels.copy}
    </button>
  );
}

/** Small print under a result: what it is based on, how to read it. */
export function Footnote({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-xs text-muted-foreground">{children}</p>;
}

export function Muted({ children }: { children: ReactNode }) {
  return <span className="text-muted-foreground">{children}</span>;
}

/** The answer itself, large, at the top of a result; `note` says what it is, `tone` colours the card by verdict. */
export function Hero({ children, unit, note, aside, tone = 'neutral', extra }: { children: ReactNode; unit?: ReactNode; note?: ReactNode; aside?: ReactNode; tone?: Tone; /** Under the answer, across the card (a bar). */ extra?: ReactNode }) {
  return (
    <div className={cn('mb-3 rounded-3xl p-5 sm:p-7', tone === 'neutral' ? 'bg-card' : TONE[tone])}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="min-w-0 break-all text-[min(2.25rem,8.6vw)] font-semibold leading-tight tracking-tight tabular-nums sm:text-5xl">{children}</span>
        {unit && <span className="text-base">{unit}</span>}
        {aside}
      </div>
      {note && <p className={cn('mt-2 text-sm', tone === 'neutral' ? 'text-muted-foreground' : 'text-foreground')}>{note}</p>}
      {extra}
    </div>
  );
}

const RING = { good: 'text-good', warn: 'text-warn', bad: 'text-bad', neutral: 'text-muted-foreground' };

/** A score out of 100 as a ring with the number inside. */
export function ScoreRing({ score, tone }: { score: number | null; tone: Tone }) {
  const radius = 44;
  const length = 2 * Math.PI * radius;
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label={score === null ? '—' : `${score} / 100`} className={cn('size-28 shrink-0 sm:size-32', RING[tone])}>
      <circle cx={50} cy={50} r={radius} fill="none" stroke="currentColor" strokeWidth={8} opacity={0.18} />
      {!!score && <circle cx={50} cy={50} r={radius} fill="none" stroke="currentColor" strokeWidth={8} strokeLinecap="round" strokeDasharray={`${(length * score) / 100} ${length}`} transform="rotate(-90 50 50)" />}
      <text x={50} y={51} textAnchor="middle" dominantBaseline="central" fontSize={32} fontWeight={600} fill="currentColor">
        {score ?? '—'}
      </text>
    </svg>
  );
}

/** The look of one pill in a row of choices; `inCard` when it sits on a white card. */
export function pill(current: boolean, inCard = false) {
  return cn(
    'inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm hover:no-underline',
    current ? 'bg-primary font-medium text-primary-foreground' : ['text-foreground hover:bg-secondary', inCard ? 'bg-muted' : 'bg-card'],
  );
}

/** Links side by side as pills; on a phone the line scrolls sideways. */
export function Tabs({ items, label }: { items: { key: string; label: ReactNode; icon?: LucideIcon; href: string; current?: boolean }[]; label: string }) {
  const current = useRef<HTMLAnchorElement>(null);
  const strip = useRef<HTMLElement>(null);
  // Bring the current tab into view without moving the page.
  useEffect(() => {
    if (strip.current && current.current) strip.current.scrollLeft = current.current.offsetLeft - strip.current.clientWidth / 2 + current.current.clientWidth / 2;
  }, []);
  return (
    <nav ref={strip} aria-label={label} className="relative -mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden">
      {items.map(({ icon: Icon, ...item }) => (
        <Link
          key={item.key}
          ref={item.current ? current : undefined}
          href={item.href}
          aria-current={item.current ? 'page' : undefined}
          className={pill(!!item.current)}
        >
          {Icon && <Icon aria-hidden className="size-4" />}
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

/** The way back from a page to the list it belongs to. */
function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="-ml-3 inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm text-muted-foreground hover:bg-accent hover:no-underline">
      <ArrowLeft aria-hidden className="size-4" />
      {children}
    </Link>
  );
}

/** Headed bullet lists: the privacy page and the small print of the DNS page. */
export function TextSections({ sections }: { sections: { h: string; p: string[] }[] }) {
  return sections.map((section) => (
    <Card key={section.h} title={section.h}>
      <ul className="mt-3 space-y-2 text-sm leading-relaxed">
        {section.p.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </Card>
  ));
}

/** Page heading with a one-line description; `back` is the link above it. */
export function PageHeader({ title, lead, back }: { title: ReactNode; lead?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-6">
      {back && <BackLink href={back.href}>{back.label}</BackLink>}
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">{title}</h1>
      {lead && <p className="mt-2 text-sm text-muted-foreground">{lead}</p>}
    </div>
  );
}

const MARK_WORDS = { ja: { ok: '問題なし', warn: '注意', bad: '問題あり' }, en: { ok: 'OK', warn: 'Warning', bad: 'Problem' } };

/** In front of a finding: each verdict has its own shape as well as its colour. */
function Mark({ ok }: { ok: boolean | null | undefined }) {
  const words = MARK_WORDS[useLocale()];
  if (ok === undefined) return <span className="w-5 shrink-0" />;
  const [Icon, colour, word] = ok === null ? ([CircleAlert, 'text-warn', words.warn] as const) : ok ? ([CircleCheck, 'text-good', words.ok] as const) : ([CircleX, 'text-bad', words.bad] as const);
  return <Icon role="img" aria-label={word} className={`mt-0.5 size-5 shrink-0 ${colour}`} />;
}

export type Check = { ok?: boolean | null; label: ReactNode; value?: ReactNode };

/** A list of findings, one per line: mark, what was checked, the answer.
 * Leave `ok` out for plain facts that are neither good nor bad. */
export function Checks({ items }: { items: Check[] }) {
  const marked = items.some((item) => item.ok !== undefined);
  return (
    <Surface>
      <ul className="divide-y divide-border">
        {items.map((item, i) => (
          <li key={i} className="flex gap-3 py-3 text-[15px]">
            {marked && <Mark ok={item.ok} />}
            {/* A phone is too narrow for two columns: the answer goes under its label. */}
            <div className="min-w-0 flex-1 sm:flex sm:gap-3">
              <div className="shrink-0 text-[13px] text-muted-foreground sm:w-48 sm:text-[15px]">{item.label}</div>
              <div className={`min-w-0 break-words ${item.ok === false ? 'font-semibold' : ''}`}>{item.value}</div>
            </div>
          </li>
        ))}
      </ul>
    </Surface>
  );
}

/** Everything that is not the answer goes in here, closed by default. */
export function More({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group mt-3">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-3xl bg-card px-5 py-3 text-sm font-medium hover:bg-accent sm:px-6 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">{label}</span>
        <ChevronDown aria-hidden className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="mt-6">{children}</div>
    </details>
  );
}

/** The × inside a text box: shown only when there is text; clears it and keeps focus there. */
export function ClearButton({ show, onClear, label, targetId }: { show: boolean; onClear: () => void; label: string; targetId: string }) {
  if (!show) return null;
  return (
    <button
      type="button"
      onClick={() => {
        onClear();
        document.getElementById(targetId)?.focus();
      }}
      aria-label={label}
      title={label}
      className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground"
    >
      <X aria-hidden className="size-4" />
    </button>
  );
}

/** Seconds since this was first shown, from 2 s on ("8s"); put it next to a "running…" text. */
export function Elapsed() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1_000);
    return () => clearInterval(timer);
  }, []);
  return seconds >= 2 ? <span className="ml-2 font-mono">{seconds}s</span> : null;
}

/** "調べています… 4s": some lookups take 10–25 s, so show that time is passing. */
export function Loading({ label }: { label: string }) {
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-busy="true" aria-live="polite">
      <LoaderCircle aria-hidden className="size-4 animate-spin text-primary motion-reduce:animate-none" />
      {label}…
      <Elapsed />
    </p>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return (
    <p className="flex gap-3 rounded-3xl bg-bad-soft px-5 py-4 text-sm font-medium text-bad">
      <CircleX aria-hidden className="size-5 shrink-0" />
      {message}
    </p>
  );
}

/** The button that starts a test; while it runs, `running` says what is being done. */
export function RunButton({ onClick, running, label }: { onClick: () => void; running: string | false; label: string }) {
  return (
    <Button type="button" onClick={onClick} disabled={running !== false} className="h-11 rounded-full px-6">
      {running === false ? label : <>{running}…<Elapsed /></>}
    </Button>
  );
}

export type TileItem = { href: string; name: string; description: string; icon: LucideIcon };

/** One page to go to: icon, name, what it answers. */
export function Tile({ href, name, description, icon: Icon }: TileItem) {
  return (
    <Link href={href} className="flex h-full flex-col rounded-3xl bg-card p-4 text-foreground transition-colors hover:bg-secondary hover:no-underline sm:p-5">
      <span className="mb-2 flex size-9 items-center justify-center rounded-full bg-secondary sm:mb-3 sm:size-10 text-secondary-foreground">
        <Icon aria-hidden className="size-5" />
      </span>
      <span className="font-semibold leading-snug">{name}</span>
      <span className="mt-1 text-[13px] leading-snug text-muted-foreground">{description}</span>
    </Link>
  );
}
