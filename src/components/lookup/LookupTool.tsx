'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { DIAGNOSTICS, diagnosticUrl, type DiagnosticData } from '@/lib/diagnostics';
import { resultCache } from '@/lib/resultCache';
import { curlFor } from '@/lib/cli/commands';
import { ToolFrame, type ToolNames } from '../Frame';
import { ResultActions } from '../ResultActions';
import { ErrorBox, Waiting } from '../ui';
import RegionProgress from './RegionProgress';
import type {Progress} from '@/lib/progress';
import HistoryPanel from './HistoryPanel';
import SearchBox from '../SearchBox';
import { fill } from '@/i18n/text';
import { GUIDES, isGuide, nextStep, stepHref, webAction } from './guides';
import { toolsFor,EXAMPLES, fetchTool, type Snapshot, type Tool } from './tools';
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

type State = { key: string } & ({ status: 'loading';progress?:Progress[] } | { status: 'error'; error: string } | { status: 'done'; result: Snapshot<Tool> });

// Each renderer knows the shape of its own tool's response.
const RENDERERS: { [K in Tool]: (props: ResultProps<DiagnosticData[K]>) => ReactNode } = {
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

// Short-lived navigation history, in memory only. A manual retry always
// asks the API again. The server still enforces each source's cache policy.
const answers = resultCache<Snapshot<Tool>>(32);
const KEEP_MS = 60_000;

function Result<K extends Tool>({ result, ...props }: { result: Snapshot<K> } & Omit<ResultProps<DiagnosticData[K]>, 'data'>) {
  const Render: (props: ResultProps<DiagnosticData[K]>) => ReactNode = RENDERERS[result.tool];
  return <Render data={result.data} {...props} />;
}

async function loadResult(tool: Tool, query: string, extra: string,notify:(row:Progress)=>void): Promise<Snapshot<Tool>> {
  const response = await fetchTool(tool, query, Object.fromEntries(new URLSearchParams(extra)),notify);
  if (!response.ok) throw new Error(response.error);
  return response;
}

export default function LookupTool({ tool, locale, t, common, names }: { tool: Tool; locale: Locale; t: Dictionary['lookup']; common: Dictionary['common']; names: ToolNames }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const query = params.get('q') ?? '';
  // Extra parameters a tool reads from the URL (mail selector, DNS type, IP family).
  // As one string, so the effect below only runs again when a value changes.
  const extra = new URLSearchParams(DIAGNOSTICS[tool].params.flatMap((name) => (params.get(name) ? [[name, params.get(name)!]] : []))).toString();
  const extras = Object.fromEntries(new URLSearchParams(extra));
  const [input, setInput] = useState(query);
  const key = diagnosticUrl(tool, query, extras);
  const [current, setCurrent] = useState<State | null>(null);
  const state = current?.key === key ? current : null;
  const [attempt, setAttempt] = useState(0);

  useEffect(() => setInput(query), [query]);

  useEffect(() => {
    if (!query) return;
    let live = true;
    setCurrent({ key, status: 'loading' });
    void answers.get(key, KEEP_MS, () => loadResult(tool, query, extra,row=>{
      if(live)setCurrent(prev=>prev?.key===key&&prev.status==='loading'?{...prev,progress:[...prev.progress??[],row]}:prev);
    })).then(
      (result) => { if (live) setCurrent({ key, status: 'done', result }); },
      (error: Error) => { if (live) setCurrent({ key, status: 'error', error: error.message }); },
    );
    return () => {
      live = false;
    };
  }, [key, tool, query, extra, attempt]);

  function submit() {
    const value = input.trim();
    if (value && value === query) {
      answers.forget(key);
      setAttempt((n) => n + 1);
    } else if (value) router.push(`${pathname}?${new URLSearchParams({ q: value, ...extras, ...(isGuide(guide) ? { guide } : {}), ...(scope ? { scope } : {}) })}`);
  }

  const guide = params.get('guide');
  const failure = tool === 'http' && state?.status === 'error' ? webAction({ error: state.error }) : null;
  const follow = failure === 'dns' || failure === 'ssl' || failure === 'ping' ? failure : null;
  const scope = guide === 'moved' && ['mail','web'].includes(params.get('scope') ?? '') ? params.get('scope') : null;
  function suggestedStep() {
    if (!isGuide(guide)) return null;
    if (guide === 'owner' && tool === 'ipinfo') return null;
    if (scope === 'mail' && tool === 'dns') return 'mail';
    if (scope === 'web' && tool === 'ssl') return null;
    if (guide === 'site' && tool === 'http') {
      if (state?.status === 'error') return follow;
      if (state?.status === 'done' && 'hops' in state.result.data) {
        const { final, challenged } = state.result.data;
        if (challenged || final.status >= 300) return null;
      }
    }
    return nextStep(guide, tool);
  }
  const next = suggestedStep();
  const related = state?.status==='done' && tool!=='ipinfo' && !guide ? toolsFor(query).filter(id=>id!==tool).slice(0,3) : [];
  const ja = locale === 'ja';

  return (
    <ToolFrame tool={tool} query={query} title={t.tools[tool].name} lead={t.tools[tool].description} t={t} names={names} locale={locale}>
      <SearchBox id="tool-input" value={input} onChange={setInput} onSubmit={submit} placeholder={t.tools[tool].placeholder} busy={input.trim() === query && state?.status === 'loading'} submit={input.trim() === query && state?.status === 'done' ? t.refresh : t.submit} clear={common.clear} autoFocus={!query} />
      {!query && (
        <p className="mt-2 flex flex-wrap items-center gap-x-4 px-1 text-sm text-muted-foreground">
          {t.empty}
          {EXAMPLES[tool].map((example) => (
            <Link key={example} href={`${pathname}?q=${encodeURIComponent(example)}`} className="inline-flex min-h-9 items-center">
              {example}
            </Link>
          ))}
        </p>
      )}

      <div className="flow-root">
      {state?.status==='done'&&<button type="button" className="float-right ml-2 mt-1 min-h-10 rounded-full px-3 text-[13px] text-primary hover:bg-accent" onClick={()=>document.getElementById('result-export')?.focus()}>{ja?'共有・出力':'Export'} ↓</button>}
      <HistoryPanel regions={common.regions} locale={locale} t={t} current={state?.status === 'done' ? {
        tool, query, parameters: extras, data: state.result.data, receivedAt: state.result.receivedAt,
      } : undefined} /></div>
      <div className={state?.status === 'done' ? 'mt-1' : 'mt-4'}>
        {state?.status === 'loading' && (tool==='ping'||tool==='propagation'?<RegionProgress rows={state.progress??[]} common={common} t={t}/>:<Waiting label={t.tools[tool].name+" · "+t.checking} />)}
        {state?.status === 'error' && <><ErrorBox message={t.errors[state.error] ?? t.errors.lookup_failed} /><button className="min-h-11 px-3 text-sm text-primary" onClick={submit}>{ja?'再試行':'Retry'}</button></>}
        {follow && (
          <div className="mt-3 rounded-3xl bg-card px-5 py-4 text-[15px]">
            {follow === 'dns' ? ja ? '名前解決で止まりました。DNS の応答と委任先を確認してください。' : 'Check DNS answers and delegation.'
              : follow === 'ssl' ? ja ? '証明書の検証で止まりました。有効期限と対象ホスト名を確認してください。' : 'Check the certificate expiry and hostname.'
              : ja ? '接続が完了しませんでした。複数の拠点から応答を比較できます。Ping だけで Web の停止は判定できません。' : 'Compare reachability across regions. A failed ping alone does not prove a web outage.'}
            {guide !== 'site' && <Link className="mt-2 block w-fit" href={stepHref(locale, 'site', follow, query)}>{t.tools[follow].name} →</Link>}
          </div>
        )}
        {state?.status === 'done' && (
          <>
            {guide === 'owner' && tool === 'ipinfo' && 'addresses' in state.result.data && (
              <div className="mb-3 rounded-3xl bg-card px-5 py-3">
                <p className="text-sm">{ja ? 'BGP で確認する IP を選択' : 'Choose an IP to inspect in BGP'}</p>
                {state.result.data.addresses.map(({ip}) => (
                  <Link key={ip} className="block break-all py-1.5 font-mono text-sm" href={stepHref(locale, 'owner', 'bgp', ip)}>{ip} →</Link>
                ))}
              </div>
            )}
            <Result key={key} result={state.result} t={t} common={common} locale={locale} />
            {related.length>0&&<nav aria-label={ja?'同じ対象を調べる':'Check the same target'} className="mt-5 flex flex-wrap items-center gap-2 text-sm">
              <span className="mr-1 text-muted-foreground">{ja?'関連ツール':'Related tools'}</span>
              {related.map(id=><Link key={id} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-card px-4 hover:bg-accent hover:no-underline" href={'/'+locale+'/lookup/'+id+'?q='+encodeURIComponent(query)}>{t.tools[id].name} <ArrowRight aria-hidden className="size-3.5"/></Link>)}
            </nav>}
            <ResultActions api={key} command={curlFor(tool,query,locale,extras)}
              json={()=>JSON.stringify({query, parameters:extras,...state.result},null,2)}
              meta={<span title={t.cacheNote}>
                {t.received} <time dateTime={state.result.receivedAt}>{new Date(state.result.receivedAt).toLocaleString(locale)}</time>
                {' · '}{state.result.elapsedMs} ms
                {state.result.cache === 'hit' && ` · ${t.cacheHit}`}
                {state.result.cache === 'shared' && ` · ${t.sharedRequest}`}
              </span>}
            />
          </>
        )}
        {isGuide(guide) && (state?.status === 'error' || state?.status === 'done') && (
          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
            {next && (
              <Link href={stepHref(locale, guide, next, query) + (scope ? '&scope=' + scope : '')} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 py-2 text-[15px] font-medium text-primary-foreground hover:no-underline">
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
