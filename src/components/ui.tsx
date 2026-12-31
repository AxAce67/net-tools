'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { cn } from 'cn';
import { Check as CheckIcon, ChevronDown, CircleAlert, CircleCheck, CircleX, Copy, Info, LoaderCircle, X, type LucideIcon } from 'lucide-react';
import { useLocale } from '@/i18n/useLocale';
import { flagOf } from '@/lib/flag';
import { Badge as BadgeBase } from './shadcn/badge';
import { Button } from './shadcn/button';
import { Card as CardBase } from './shadcn/card';
import { Skeleton } from './shadcn/skeleton';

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
    <CardBase className={cn('block min-w-0 rounded-3xl border-0 px-4 py-2 shadow-none sm:px-6', className)}>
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
    <section className="mt-5 first:mt-0">
      {title && (
        <header className="mb-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 [overflow-wrap:anywhere]">
          <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
          {aside && <div className="flex items-center gap-2 text-[13px] text-muted-foreground">{aside}</div>}
        </header>
      )}
      <Surface className="py-4 sm:py-5">{children}</Surface>
    </section>
  );
}

/** One label/value line. */
export function Row({ label, children, mono = false }: { label: ReactNode; children: ReactNode; mono?: boolean }) {
  return (
    <div className="grid gap-x-6 gap-y-1 border-b border-border/65 py-2.5 last:border-b-0 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] [overflow-wrap:anywhere]">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className={`min-w-0 break-words text-[15px] ${mono ? 'font-mono text-[13px]' : ''}`}>{children}</div>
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
                    {c > 0 && columns[c] && <span className="block text-[13px] text-muted-foreground">{columns[c]}</span>}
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
    <div className="overflow-x-auto overscroll-x-contain [scrollbar-width:thin]">
      <table className="w-full border-collapse text-sm tabular-nums">
        <thead>
          <tr className="border-b border-border text-left">
            {columns.map((column, i) => (
              <th key={i} scope="col" className="whitespace-nowrap py-2.5 pr-4 sm:pr-6 text-[13px] font-normal text-muted-foreground last:pr-0">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, r) => (
            <tr key={r} className="border-b border-border align-top last:border-b-0 hover:bg-accent/50">
              {cells.map((cell, c) => (
                <td key={c} className={`py-2.5 pr-4 sm:pr-6 last:pr-0 ${mono.includes(c) ? 'break-all font-mono text-[13px]' : ''} ${nowrap.includes(c) ? 'w-px whitespace-nowrap' : ''}`}>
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
  return <div className="mt-2 text-[13px] text-muted-foreground">{children}</div>;
}

export function CopyButton({ text, labels, small = false }: { text: string | (() => string); labels: { copy: string; copied: string }; /** The icon alone, for a list of values. */ small?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const ja = useLocale() === 'ja';
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(typeof text === 'string' ? text : text());
          setFailed(false);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          setFailed(true);
          setTimeout(() => setFailed(false), 2000);
        }
      }}
      className="-my-2 inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3 sm:h-9 text-[13px] font-medium text-primary hover:bg-accent"
    >
      {copied ? <CheckIcon aria-hidden className="size-3.5" /> : <Copy aria-hidden className="size-3.5" />}
      <span aria-live="polite" className={small && !failed ? 'sr-only' : undefined}>{failed ? (ja ? 'コピーできません' : 'Copy failed') : copied ? labels.copied : labels.copy}</span>
    </button>
  );
}

/** Small print under a result: what it is based on, how to read it. */
/** A country's flag, before its name. Hidden from screen readers, which would say the country twice. */
export function Flag({ code }: { code: string | null | undefined }) {
  const flag = flagOf(code);
  return flag && <span aria-hidden className="mr-1.5 inline-block align-[-0.1em] font-[Flags] text-[1.3em] leading-none">{flag}</span>;
}

export function Footnote({ children }: { children: ReactNode }) {
  return <p className="mt-3 px-1 text-[13px] leading-relaxed text-muted-foreground">{children}</p>;
}

export function Muted({ children }: { children: ReactNode }) {
  return <span className="text-muted-foreground">{children}</span>;
}

const VERDICT_ICON = { good: CircleCheck, warn: CircleAlert, bad: CircleX, neutral: null };
const VERDICT_COLOUR: Record<Tone, string> = { good: 'text-good', warn: 'text-warn', bad: 'text-bad', neutral: 'text-muted-foreground' };

/** The answer itself, in words, at the top of a result; `note` adds the one detail that belongs to it, `tone` is the verdict. */
export function Hero({ children, note, tone = 'neutral', extra }: { children: ReactNode; note?: ReactNode; tone?: Tone; /** Under the answer, across the card (a bar). */ extra?: ReactNode }) {
  const Icon = VERDICT_ICON[tone];
  return (
    <div className={cn('mb-3 flex gap-2.5 rounded-3xl px-5 py-4 text-foreground sm:gap-3 sm:px-6 sm:py-5',
      tone === 'neutral' ? 'bg-card' : { good: 'bg-good-soft', warn: 'bg-warn-soft', bad: 'bg-bad-soft' }[tone],
    )}>
      {Icon && <Icon aria-hidden className={cn('mt-1 size-6 shrink-0 sm:size-7', VERDICT_COLOUR[tone])} />}
      <div className="min-w-0 flex-1">
        <p className="text-balance text-xl font-semibold leading-snug tracking-tight [overflow-wrap:anywhere] sm:text-2xl">{children}</p>
        {note && <p className={cn('mt-1 text-[15px] [overflow-wrap:anywhere]', (tone === 'neutral' || tone === 'good') && 'text-muted-foreground')}>{note}</p>}
        {extra}
      </div>
    </div>
  );
}

/** A score out of 100 as a ring with the number inside. */
export function ScoreRing({ score, tone }: { score: number | null; tone: Tone }) {
  const radius = 44;
  const length = 2 * Math.PI * radius;
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label={score === null ? '—' : `${score} / 100`} className={cn('size-24 shrink-0 sm:size-28', VERDICT_COLOUR[tone])}>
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
    'inline-flex h-9 pointer-coarse:h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm hover:no-underline',
    current ? 'bg-primary font-medium text-primary-foreground' : ['text-foreground hover:bg-secondary', inCard ? 'bg-muted' : 'bg-card'],
  );
}

/** Headed bullet lists: the privacy page and the small print of the DNS page. */
export function TextSections({ sections }: { sections: { h: string; p: string[] }[] }) {
  return sections.map((section) => (
    <section key={section.h} className="mt-3 max-w-3xl rounded-3xl bg-card p-5 sm:p-6">
      <h2 className="text-lg font-semibold">{section.h}</h2>
      <ul className="mt-2 space-y-2 text-[15px] leading-7">
        {section.p.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </section>
  ));
}

/** Page heading with a one-line description. */
export function PageHeader({ title, lead }: { title: ReactNode; lead?: ReactNode }) {
  return (
    <div className="mb-5">
      <h1 className="text-balance text-2xl font-semibold tracking-tight">{title}</h1>
      {lead && <p className="mt-1 text-[15px] text-muted-foreground">{lead}</p>}
    </div>
  );
}

const MARK_WORDS = { ja: { ok: '問題なし', warn: '注意', bad: '問題あり' }, en: { ok: 'OK', warn: 'Warning', bad: 'Problem' } };

type Verdict = boolean | null | 'info' | 'pending';

/** In front of a finding: each verdict has its own shape as well as its colour. */
function Mark({ ok }: { ok: Verdict }) {
  const words = MARK_WORDS[useLocale()];
  if (ok === 'info') return <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />;
  if (ok === 'pending') return <LoaderCircle aria-hidden className="mt-0.5 size-5 shrink-0 animate-spin text-primary motion-reduce:animate-none" />;
  const [Icon, colour, word] = ok === null ? ([CircleAlert, 'text-warn', words.warn] as const) : ok ? ([CircleCheck, 'text-good', words.ok] as const) : ([CircleX, 'text-bad', words.bad] as const);
  return <Icon role="img" aria-label={word} className={`mt-0.5 size-5 shrink-0 ${colour}`} />;
}

export type Check = { /** The verdict; `info` for something worth reading that is neither good nor bad, `pending` while it is being found out. Leave it out for a plain fact. */ ok?: Verdict; label: ReactNode; value?: ReactNode; /** What to do about it. */ hint?: ReactNode };

/** What was found: findings with a verdict one per line, then the plain facts, denser. */
export function Checks({ items }: { items: Check[] }) {
  const findings = items.filter((item) => item.ok !== undefined);
  const facts = items.filter((item) => item.ok === undefined);
  return (
    <Surface>
      {findings.length > 0 && (
        <ul className="divide-y divide-border">
          {findings.map((item, i) => (
            <li key={i} className="flex gap-3 py-3 text-[15px]">
              <Mark ok={item.ok!} />
              {/* A phone is too narrow for two columns: the answer goes under its label. */}
              <div className="min-w-0 flex-1 sm:flex sm:gap-4">
                <div className="shrink-0 text-sm text-muted-foreground sm:w-44 sm:text-[15px]">{item.label}</div>
                <div className="min-w-0 break-words">
                  <div className={item.ok === false ? 'font-semibold' : ''}>{item.value}</div>
                  {item.hint && <div className="mt-0.5 text-sm text-muted-foreground">{item.hint}</div>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {facts.length > 0 && (
        <dl className={cn('grid gap-x-8 py-2 sm:grid-cols-2 sm:gap-y-2 sm:py-3', findings.length > 0 && 'border-t border-border')}>
          {facts.map((item, i) => (
            // Beside its label on a phone, under it on a wide screen with two facts per line.
            <div key={i} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 py-1.5 sm:block">
              <dt className="text-sm text-muted-foreground max-sm:pt-px">{item.label}</dt>
              <dd className="min-w-0 break-words text-[15px]">{item.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </Surface>
  );
}

/** One topic of supporting detail, closed by default. One `More` per topic, so that its label says exactly what opens. */
export function More({ label, aside, open, children }: { label: ReactNode; aside?: ReactNode; /** Open from the start. */ open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group mt-3 rounded-3xl bg-card open:ring-1 open:ring-border">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-3xl group-open:text-primary px-4 py-3 text-[15px] font-medium hover:bg-accent sm:px-6 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{label}</span>
        {aside !== undefined && <span className="max-w-[45%] text-right text-sm font-normal tabular-nums text-muted-foreground [overflow-wrap:anywhere]">{aside}</span>}
        <ChevronDown aria-hidden className="size-5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none group-open:rotate-180 group-open:text-primary" />
      </summary>
      <div className="px-4 pt-1 pb-4 sm:px-6 [overflow-wrap:anywhere]">
        <InCard value={true}>{children}</InCard>
      </div>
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

/** "調べています… 4s": some lookups take 10–25 s, so show that time is passing. The one way to say that something is being done. */
export function Loading({ label }: { label: string }) {
  return (
    <p className="flex min-h-11 items-center gap-2 px-1 text-[15px] text-muted-foreground" aria-busy="true" aria-live="polite">
      <LoaderCircle aria-hidden className="size-5 animate-spin text-primary motion-reduce:animate-none" />
      <span>
        {label}…
        <Elapsed />
      </span>
    </p>
  );
}

/** Loading, with the outline of the answer to come, for a page whose answer replaces it as a whole. */
export function Waiting({ label }: { label: string }) {
  return (
    <>
      <Loading label={label} />
      <div aria-hidden className="mt-2 space-y-3">
        <Skeleton className="h-24 rounded-3xl bg-card motion-reduce:animate-none" />
        <Skeleton className="h-56 rounded-3xl bg-card motion-reduce:animate-none" />
      </div>
    </>
  );
}

/** In place of a single value that is not there yet. */
export function Pending({ className }: { className?: string }) {
  const word = { ja: '調べています', en: 'Checking' }[useLocale()];
  return (
    <span className="inline-block align-middle">
      <Skeleton aria-hidden className={cn('h-4 w-28 bg-muted motion-reduce:animate-none', className)} />
      <span className="sr-only">{word}</span>
    </span>
  );
}

/** `ours`: the test cannot run right now for a reason on our side, so nothing here may look like a fault of what was checked. */
export function ErrorBox({ message, ours = false }: { message: string; ours?: boolean }) {
  const Icon = ours ? Info : CircleX;
  return (
    <p role="alert" className={`flex gap-3 [overflow-wrap:anywhere] rounded-3xl px-5 py-4 text-[15px] font-medium ${ours ? 'bg-card text-foreground' : 'bg-bad-soft text-bad'}`}>
      <Icon aria-hidden className={`size-5 shrink-0 ${ours ? 'text-muted-foreground' : ''}`} />
      {message}
    </p>
  );
}

/** The button that starts a test, and in its place, while it runs, what is being done (`running`). `extra`: a further test below an answer. */
export function RunButton({ onClick, running, label, extra = false }: { onClick: () => void; running: string | false; label: string; extra?: boolean }) {
  if (running !== false) return <Loading label={running} />;
  return (
    <Button type="button" variant={extra ? 'outline' : 'default'} onClick={onClick} className={cn('h-11 rounded-full px-6', extra && 'bg-card shadow-none')}>
      {label}
    </Button>
  );
}

export type LinkItem = { href: string; name: string; description: string; icon: LucideIcon; action?: ReactNode };

/** Pages to go to, one per line: icon, name, what it answers. */
export function LinkList({ items, className }: { items: LinkItem[]; className?: string }) {
  return (
    <ul className={className}>
      {items.map(({ href, name, description, icon: Icon, action }) => (
        <li key={href} className="flex items-center">
          <Link href={href} className="flex min-w-0 flex-1 min-h-14 items-center gap-3 rounded-xl px-2 py-2.5 text-foreground hover:bg-accent hover:no-underline">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
              <Icon aria-hidden className="size-[18px]" />
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-medium leading-snug">{name}</span>
              <span className="block text-[13px] leading-snug text-muted-foreground">{description}</span>
            </span>
          </Link>
          {action}
        </li>
      ))}
    </ul>
  );
}
