'use client';

import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { fill, listText } from '@/i18n/text';
import { fetchMyIp, type MyIp } from '@/lib/myIp';
import { Checks, Footnote, Hero, RunButton, type Check } from '../ui';
import { useKept } from '../useKept';
import { fetchTrace, usesWarp, type Trace } from './trace';
import { siteAddresses, webrtcAddresses } from './webrtc';

// Does this connection look like it goes through a VPN or proxy? Only clues,
// each shown on its own: the device's time zone against the IP's place, a
// data-centre network, WebRTC showing another address, Cloudflare WARP.

// Networks that are mostly servers, clouds and VPN exits rather than homes.
const DATA_CENTRES = [
  'amazon', 'aws', 'google cloud', 'microsoft', 'azure', 'digitalocean', 'linode', 'akamai', 'ovh', 'hetzner', 'contabo', 'vultr', 'choopa',
  'm247', 'datacamp', 'cdn77', 'leaseweb', 'oracle', 'alibaba', 'tencent', 'cloudflare', 'g-core', 'gcore', 'packethub', 'hostinger', 'ionos',
  'scaleway', 'psychz', 'quadranet', 'colocrossing', 'zenlayer', 'hostroyale', 'tzulo', 'clouvider', 'xtom', 'buyvm', 'frantech', 'servers.com',
  'sakura internet', 'idc frontier', 'kagoya', 'proton', 'mullvad', 'nordvpn', 'expressvpn', 'surfshark', 'private internet access', 'ipxo',
];

/** "+09:00" style offset of a time zone right now. */
function offset(timeZone: string): string | null {
  try {
    const part = new Intl.DateTimeFormat('en', { timeZone, timeZoneName: 'longOffset' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName');
    return part?.value.replace('GMT', '') || '+00:00';
  } catch {
    return null;
  }
}

type Facts = { ip: MyIp | null; trace: Trace | null; site: string[]; rtc: Awaited<ReturnType<typeof webrtcAddresses>> };

function cluesFrom({ ip, trace, site, rtc }: Facts, t: Dictionary['me']['vpn'], locale: Locale): Check[] {
  const clues: Check[] = [];

  const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const place = ip?.location?.timeZone;
  if (device && place) {
    const same = offset(device) === offset(place);
    clues.push({ ok: same ? true : null, label: t.timeZone, value: fill(same ? t.tzSame : t.tzDiffer, { device, place }) });
  } else {
    clues.push({ label: t.timeZone, value: fill(t.tzUnknown, { device: device || '?' }) });
  }

  const asn = ip?.asn;
  if (asn?.org) {
    const dc = DATA_CENTRES.some((word) => asn.org.toLowerCase().includes(word));
    clues.push({ ok: dc ? null : true, label: t.network, value: fill(dc ? t.dataCentre : t.isp, { org: `${asn.org} AS${asn.number}` }) });
  }

  if (!rtc) {
    clues.push({ label: t.webrtc, value: t.rtcOff });
  } else {
    const other = rtc.publicIps.filter((a) => !site.includes(a));
    clues.push({ ok: other.length ? null : true, label: t.webrtc, value: other.length ? fill(t.rtcDiffer, { ips: listText(locale, other) }) : t.rtcSame });
  }

  if (trace) {
    const warp = usesWarp(trace);
    clues.push({ ok: warp ? null : true, label: t.warp, value: warp ? t.warpOn : t.warpOff });
  }

  return clues;
}

export default function VpnTest({ t, again, locale }: { t: Dictionary['me']['vpn']; again: string; locale: Locale }) {
  const [state, setState] = useKept<'idle' | 'running' | Facts>('vpn', 'idle');

  async function run() {
    setState('running');
    const [ip, trace, site, rtc] = await Promise.all([fetchMyIp().catch(() => null), fetchTrace(), siteAddresses(), webrtcAddresses()]);
    setState({ ip, trace, site, rtc });
  }

  if (state === 'idle' || state === 'running') {
    return (
      <>
        <RunButton onClick={run} running={state === 'running' && t.running} label={t.start} />
        <Footnote>{t.before}</Footnote>
      </>
    );
  }
  const clues = cluesFrom(state, t, locale);
  const signs = clues.filter((c) => c.ok === null).length;
  return (
    <>
      <Hero tone={signs ? 'warn' : 'good'}>{signs ? fill(t.likely, { count: signs }) : t.unlikely}</Hero>
      <Checks items={clues} />
      <div className="mt-5"><RunButton onClick={run} running={false} label={again} /></div>
      <Footnote>{t.note}</Footnote>
    </>
  );
}
