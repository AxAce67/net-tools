'use client';

import { SaveResult } from '../lookup/SavedResults';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { fill, listText } from '@/i18n/text';
import type { Region } from '@/lib/agents';
import { akiDnsSite, leakResolvers, type LeakResolver } from '@/lib/akiDns';
import { fetchMyIp, type MyIp } from '@/lib/myIp';
import { countryName, providerName } from '@/lib/place';
import { ErrorBox, Flag, Footnote, Hero, RunButton, Surface, Waiting } from '../ui';
import { useKept } from '../useKept';

// Which DNS servers this device really uses (see leakResolvers), and whether
// they belong to the visitor's own provider.

export default function DnsLeakTest({ t, again, regions, locale }: { t: Dictionary['me']['dnsleak']; again: string; regions: Record<Region, string>; locale: Locale }) {
  const [state, setState] = useKept<'idle' | 'running' | 'failed' | { resolvers: LeakResolver[]; mine: MyIp | null }>('dnsleak', 'idle');

  async function run() {
    setState('running');
    const [resolvers, mine] = await Promise.all([leakResolvers(), fetchMyIp().catch(() => null)]);
    setState(resolvers ? { resolvers, mine } : 'failed');
  }

  if (state === 'running') return <Waiting label={t.running} />;
  if (state === 'idle') return <RunButton onClick={run} running={false} label={t.start} />;
  const retry = <div className="mt-5"><RunButton onClick={run} running={false} label={again} /></div>;
  if (state === 'failed' || !state.resolvers.length) return <><ErrorBox message={state === 'failed' ? t.failed : t.none} />{retry}</>;

  const myAsn = state.mine?.asn?.number;
  const name = (r: LeakResolver) => {
    const site = akiDnsSite(r.ip);
    return site ? fill(t.aki, { site: regions[site] }) : providerName(r.asn, locale);
  };
  // An address nobody could name says nothing in the headline; all of them are listed below.
  const providers = [...new Set(state.resolvers.map(name).filter((n) => n !== null))];
  const comparable = myAsn !== undefined && state.resolvers.every((r) => r.asn?.number !== undefined);
  const sameAsLine = myAsn !== undefined && state.resolvers.every((r) => r.asn?.number === myAsn);
  const alsoOwn = myAsn !== undefined && state.resolvers.some((r) => r.asn?.number === myAsn);
  return (
    <>
      <Hero note={!comparable ? locale === 'ja' ? '回線との比較に必要な情報が不足しています。' : 'Provider information is incomplete.' : sameAsLine ? t.sameAsLine : alsoOwn ? t.mixed : t.differentFromLine}>{providers.length ? listText(locale, providers) : state.resolvers[0].ip}</Hero>
      <Surface className="py-4">
          <p className="mb-1 text-sm text-muted-foreground">{fill(t.servers, { count: state.resolvers.length })}</p>
          <ul className="space-y-1 font-mono text-sm">
            {state.resolvers.map((r) => (
              <li key={r.ip} className="break-all py-0.5">
                {r.ip}
                <span className="text-muted-foreground">
                  {r.country && <span className="ml-3"><Flag code={r.country.code} />{countryName(r.country, locale)}</span>}
                  {r.hostname ? `  ${r.hostname}` : ''}
                </span>
              </li>
            ))}
          </ul>
      </Surface>
      {retry}
      <SaveResult tool="dnsleak" data={{comparable,sameAsLine,alsoOwn,asn:state.resolvers.map(r=>r.asn?.number).sort()}}/>
      <Footnote>{t.note}</Footnote>
    </>
  );
}
