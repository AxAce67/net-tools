'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { curlFor } from '@/lib/cli/commands';
import { ToolFrame, type ToolNames } from '../Frame';
import { CopyButton, ErrorBox, Loading, pill } from '../ui';
import { Skeleton } from '../shadcn/skeleton';
import SearchBox from '../SearchBox';
import { fill } from '@/i18n/text';
import { GUIDES, isGuide, nextStep, stepHref } from './guides';
import { EXAMPLES, fetchTool, TOOL_API, type Tool } from './tools';
import { BgpResult } from './results/bgp';
import { BlacklistResult } from './results/blacklist';
import { CheckResult } from './results/check';
import { DnsResult } from './results/dns';
import { HttpResult } from './results/http';
import { IpInfoResult } from './results/ipinfo';
import { Ipv6Result } from './results/ipv6';
import { MailResult } from './results/mail';
import { PingResult } from './results/ping';
import { PropagationResult } from './results/propagation';
import type { ResultProps } from './results/shared';
import { SslResult } from './results/ssl';
import { StackResult } from './results/stack';
import { SubdomainsResult } from './results/subdomains';
import { WhoisResult } from './results/whois';

type State = { status: 'idle' } | { status: 'loading' } | { status: 'error'; error: string } | { status: 'done'; data: unknown };

// Each renderer knows the shape of its own tool's response.
const RENDERERS: Record<Tool, (props: ResultProps<never>) => ReactNode> = {
  check: CheckResult,
  stack: StackResult,
  ipinfo: IpInfoResult,
  ping: PingResult,
  propagation: PropagationResult,
  ipv6: Ipv6Result,
  subdomains: SubdomainsResult,
  dns: DnsResult,
  whois: WhoisResult,
  ssl: SslResult,
  http: HttpResult,
  mail: MailResult,
  bgp: BgpResult,
  blacklist: BlacklistResult,
};

// Answers of the last five minutes, so that switching the language or going
// back does not ask again. A question still on its way is shared, too.
const KEEP_MS = 5 * 60_000;
const answers = new Map<string, { at: number; answer: Promise<State>; state?: State }>();

function recent(key: string): State | null {
  const entry = answers.get(key);
  return entry?.state?.status === 'done' && Date.now() - entry.at < KEEP_MS ? entry.state : null;
}

function ask(key: string, load: () => ReturnType<typeof fetchTool>): Promise<State> {
  const waiting = answers.get(key);
  if (waiting && !waiting.state) return waiting.answer;
  const answer = load().then((result): State => (result.ok ? { status: 'done', data: result.data } : { status: 'error', error: result.error }));
  const entry: { at: number; answer: Promise<State>; state?: State } = { at: Date.now(), answer };
  void answer.then((state) => Object.assign(entry, { at: Date.now(), state }));
  answers.set(key, entry);
  return answer;
}

export default function LookupTool({ tool, locale, t, common, names }: { tool: Tool; locale: Locale; t: Dictionary['lookup']; common: Dictionary['common']; names: ToolNames }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const query = params.get('q') ?? '';
  // Extra parameters a tool reads from the URL (mail selector, DNS type, IP family).
  // As one string, so the effect below only runs again when a value changes.
  const extra = new URLSearchParams((TOOL_API[tool]?.params ?? []).flatMap((name) => (params.get(name) ? [[name, params.get(name)!]] : []))).toString();
  const extras = Object.fromEntries(new URLSearchParams(extra));
  const path = TOOL_API[tool]?.path ?? `/api/${tool}`;
  const [input, setInput] = useState(query);
  const key = JSON.stringify([path, query, extra]);
  const [state, setState] = useState<State>(() => recent(key) ?? { status: 'idle' });

  // Raised to ask the same question again after an error.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => setInput(query), [query]);

  useEffect(() => {
    if (!query) {
      setState({ status: 'idle' });
      return;
    }
    const known = recent(key);
    if (known) {
      setState(known);
      return;
    }
    let live = true;
    setState({ status: 'loading' });
    void ask(key, () => fetchTool(path, query, Object.fromEntries(new URLSearchParams(extra)))).then((next) => {
      if (live) setState(next);
    });
    return () => {
      live = false;
    };
  }, [key, path, query, extra, attempt]);

  function submit() {
    const value = input.trim();
    if (value && value === query) setAttempt((n) => n + 1);
    else if (value) router.push(`${pathname}?${new URLSearchParams({ q: value, ...(isGuide(guide) ? { guide } : {}) })}`);
  }

  const Render = RENDERERS[tool];
  const guide = params.get('guide');
  const next = isGuide(guide) ? nextStep(guide, tool) : null;

  return (
    <ToolFrame tool={tool} query={query} title={t.tools[tool].name} lead={t.tools[tool].description} t={t} names={names} locale={locale}>
      <SearchBox id="tool-input" value={input} onChange={setInput} onSubmit={submit} placeholder={t.tools[tool].placeholder} submit={t.submit} clear={common.clear} autoFocus={!query} />
      {!query && (
        <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {t.empty}
          {EXAMPLES[tool].map((example) => (
            <Link key={example} href={`${pathname}?q=${encodeURIComponent(example)}`} className={pill(false)}>
              {example}
            </Link>
          ))}
        </p>
      )}

      <div className="mt-4">
        {state.status === 'loading' && (
          <>
            <Loading label={t.checking} />
            <div aria-hidden className="mt-4 space-y-3">
              <Skeleton className="h-24 rounded-3xl motion-reduce:animate-none" />
              <Skeleton className="h-56 rounded-3xl motion-reduce:animate-none" />
            </div>
          </>
        )}
        {state.status === 'error' && <ErrorBox message={t.errors[state.error] ?? t.errors.lookup_failed} />}
        {state.status === 'done' && (
          <>
            <Render data={state.data as never} t={t} common={common} locale={locale} />
            <p className="mt-6 flex flex-wrap items-center gap-x-2 gap-y-2 text-[13px] text-muted-foreground">
              <CopyButton text={() => location.href} labels={{ copy: t.share, copied: common.copied }} />
              <a href={`${path}${path.includes('?') ? '&' : '?'}${new URLSearchParams({ q: query, ...extras })}`} className="inline-flex h-9 items-center px-3 text-muted-foreground">
                JSON
              </a>
              <CopyButton text={curlFor(tool, query, locale, extras)} labels={{ copy: t.cli.copy, copied: common.copied }} />
            </p>
          </>
        )}
        {isGuide(guide) && (state.status === 'error' || state.status === 'done') && (
          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
            {next && (
              <Link href={stepHref(locale, guide, next, query)} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 py-2 text-[15px] font-medium text-primary-foreground hover:no-underline">
                {fill(t.guideNext, { step: t.guides[guide].steps[(GUIDES[guide] as readonly string[]).indexOf(next)] })}
                <ArrowRight aria-hidden className="size-4 shrink-0" />
              </Link>
            )}
            <Link href={`/${locale}/guide/${guide}`} className="inline-flex min-h-9 items-center text-sm">
              {next ? t.guideAll : t.guideEnd}
            </Link>
          </div>
        )}
      </div>
    </ToolFrame>
  );
}
