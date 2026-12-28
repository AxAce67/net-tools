'use client';

import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { fill, listText } from '@/i18n/text';
import { Checks, Hero, RunButton, Waiting } from '../ui';
import { useKept } from '../useKept';
import { siteAddresses, webrtcAddresses } from './webrtc';

// Compares the addresses WebRTC reveals (webrtc.ts) with the ones this site sees.

type Result = { site: string[]; rtc: Awaited<ReturnType<typeof webrtcAddresses>> };

export default function WebRtcTest({ t, again, locale }: { t: Dictionary['me']['webrtc']; again: string; locale: Locale }) {
  const [state, setState] = useKept<'idle' | 'running' | Result>('webrtc', 'idle');

  async function run() {
    setState('running');
    const [site, rtc] = await Promise.all([siteAddresses(), webrtcAddresses()]);
    setState({ site, rtc });
  }

  if (state === 'running') return <Waiting label={t.running} />;
  if (state === 'idle') return <RunButton onClick={run} running={false} label={t.start} />;
  const { site, rtc } = state;
  if (!rtc) return <Hero tone="good">{t.disabled}</Hero>;

  const leaked = rtc.publicIps.filter((ip) => !site.includes(ip));
  const addresses = (ips: string[]) => <span className="font-mono">{ips.join('  ')}</span>;
  return (
    <>
      <Hero tone={leaked.length ? 'bad' : 'good'} note={leaked.length ? fill(t.leakNote, { ips: listText(locale, leaked) }) : undefined}>{leaked.length ? t.leak : t.noLeak}</Hero>
      <Checks
        items={[
          { ok: rtc.localIps.length === 0, label: t.local, value: rtc.localIps.length ? addresses(rtc.localIps) : rtc.mdns ? t.localHidden : t.none },
          { label: t.seenByWebrtc, value: rtc.publicIps.length ? addresses(rtc.publicIps) : t.none },
          { label: t.seenBySite, value: site.length ? addresses(site) : t.none },
        ]}
      />
      <div className="mt-5"><RunButton onClick={run} running={false} label={again} /></div>
    </>
  );
}
