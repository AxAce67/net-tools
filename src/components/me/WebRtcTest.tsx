'use client';

import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { fill, listText } from '@/i18n/text';
import { Checks, RunButton } from '../ui';
import { useKept } from '../useKept';
import { siteAddresses, webrtcAddresses } from './webrtc';

// Compares the addresses WebRTC reveals (webrtc.ts) with the ones this site sees.

type Result = { site: string[]; rtc: Awaited<ReturnType<typeof webrtcAddresses>> };

export default function WebRtcTest({ t, locale }: { t: Dictionary['me']['webrtc']; locale: Locale }) {
  const [state, setState] = useKept<'idle' | 'running' | Result>('webrtc', 'idle');

  async function run() {
    setState('running');
    const [site, rtc] = await Promise.all([siteAddresses(), webrtcAddresses()]);
    setState({ site, rtc });
  }

  if (state === 'idle' || state === 'running') return <RunButton onClick={run} running={state === 'running' && t.running} label={t.start} />;
  const { site, rtc } = state;
  if (!rtc) return <Checks items={[{ ok: true, label: t.result, value: t.disabled }]} />;

  const leaked = rtc.publicIps.filter((ip) => !site.includes(ip));
  const addresses = (ips: string[]) => <span className="font-mono">{ips.join('  ')}</span>;
  return (
    <Checks
      items={[
        { ok: leaked.length === 0, label: t.result, value: leaked.length ? fill(t.leak, { ips: listText(locale, leaked) }) : t.noLeak },
        { label: t.seenByWebrtc, value: rtc.publicIps.length ? addresses(rtc.publicIps) : t.none },
        { label: t.seenBySite, value: site.length ? addresses(site) : t.none },
        { ok: rtc.localIps.length === 0, label: t.local, value: rtc.localIps.length ? addresses(rtc.localIps) : rtc.mdns ? t.localHidden : t.none },
      ]}
    />
  );
}
