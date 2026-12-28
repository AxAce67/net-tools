'use client';

import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { fill, listText } from '@/i18n/text';
import type { Region } from '@/lib/agents';
import { akiDnsSite, leakResolvers, type LeakResolver } from '@/lib/akiDns';
import { fetchMyIp, type MyIp } from '@/lib/myIp';
import { countryName, providerName } from '@/lib/place';
import { Checks, ErrorBox, Footnote, RunButton, Surface } from '../ui';
import { useKept } from '../useKept';

// Which DNS servers this device really uses (see leakResolvers), and whether
// they belong to the visitor's own provider.

export default function DnsLeakTest({ t, regions, locale }: { t: Dictionary['me']['dnsleak']; regions: Record<Region, string>; locale: Locale }) {
  const [state, setState] = useKept<'idle' | 'running' | 'failed' | { resolvers: LeakResolver[]; mine: MyIp | null }>('dnsleak', 'idle');

  async function run() {
    setState('running');
    const [resolvers, mine] = await Promise.all([leakResolvers(), fetchMyIp().catch(() => null)]);
    setState(resolvers ? { resolvers, mine } : 'failed');
  }

  if (state === 'idle' || state === 'running') return <RunButton onClick={run} running={state === 'running' && t.running} label={t.start} />;
  if (state === 'failed') return <ErrorBox message={t.failed} />;
  if (!state.resolvers.length) return <ErrorBox message={t.none} />;

  const myAsn = state.mine?.asn?.number;
  const name = (r: LeakResolver) => {
    const site = akiDnsSite(r.ip);
    return site ? fill(t.aki, { site: regions[site] }) : (providerName(r.asn, locale) ?? r.ip);
  };
  const providers = [...new Set(state.resolvers.map(name))];
  const sameAsLine = myAsn !== undefined && state.resolvers.every((r) => r.asn?.number === myAsn);
  return (
    <>
      <Checks
        items={[
          { label: t.result, value: listText(locale, providers) },
          { label: t.servers, value: `${state.resolvers.length}` },
          { label: t.relation, value: sameAsLine ? t.sameAsLine : t.differentFromLine },
        ]}
      />
      <div className="mt-3">
        <Surface className="py-4">
          <ul className="space-y-1 font-mono text-sm">
            {state.resolvers.map((r) => (
              <li key={r.ip} className="break-all py-0.5">
                {r.ip}
                <span className="text-muted-foreground">
                  {r.country ? `  ${countryName(r.country, locale)}` : ''}
                  {r.hostname ? `  ${r.hostname}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </Surface>
      </div>
      <Footnote>{t.note}</Footnote>
    </>
  );
}
