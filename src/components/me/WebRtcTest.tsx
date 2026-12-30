'use client';

import { SaveResult } from '../lookup/SavedResults';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { fill, listText } from '@/i18n/text';
import { useState } from 'react';
import { parseAddress, classify } from '@/lib/ip';
import { Checks, Hero, More, Footnote, RunButton, Waiting } from '../ui';
import { useKept } from '../useKept';
import { siteAddresses, webrtcAddresses } from './webrtc';

// Compares the addresses WebRTC reveals (webrtc.ts) with the ones this site sees.

type Result = { site: string[]; rtc: Awaited<ReturnType<typeof webrtcAddresses>> };

export default function WebRtcTest({ t, again, locale }: { t: Dictionary['me']['webrtc']; again: string; locale: Locale }) {
  const [wan, setWan] = useState('');
  const ja = locale === 'ja';
  const address = parseAddress(wan.trim());
  const [state, setState] = useKept<'idle' | 'running' | Result>('webrtc', 'idle');

  async function run() {
    setState('running');
    const [site, rtc] = await Promise.all([siteAddresses(), webrtcAddresses()]);
    setState({ site, rtc });
  }

  if (state === 'running') return <Waiting label={t.running} />;
  if (state === 'idle') return <RunButton onClick={run} running={false} label={t.start} />;
  const { site, rtc } = state;
  if (!rtc)
    return (
      <>
        <Hero>{t.disabled}</Hero>
        <RunButton onClick={run} running={false} label={again} />
      </>
    );

  const comparable = site.length > 0 && rtc.publicIps.length > 0;
  const leaked = rtc.publicIps.filter((ip) => !site.includes(ip));
  const addresses = (ips: string[]) => <span className="font-mono">{ips.join('  ')}</span>;
  return (
    <>
      {!comparable ? <Hero>{ja ? '公開 IP を比較できませんでした' : 'Not enough public IP data to compare'}</Hero> : <Hero tone={leaked.length ? 'bad' : 'good'} note={leaked.length ? fill(t.leakNote, { ips: listText(locale, leaked) }) : undefined}>
        {leaked.length ? t.leak : t.noLeak}
      </Hero>}
      <Checks
        items={[
          { ok: rtc.localIps.length === 0, label: t.local, value: rtc.localIps.length ? addresses(rtc.localIps) : rtc.mdns ? t.localHidden : t.none },
          { label: t.seenByWebrtc, value: rtc.publicIps.length ? addresses(rtc.publicIps) : t.none },
          { label: t.seenBySite, value: site.length ? addresses(site) : t.none },
        ]}
      />
      <More label="NAT / CGNAT">
        <Footnote>
          {ja
            ? 'ルーターの WAN 側 IPv4 と STUN の観測値を比較します。入力はこの画面だけで処理します。'
            : 'Compare your router WAN IPv4 to the STUN address. This input stays in the browser.'}
        </Footnote>
        <label className="mt-3 block text-sm">
          WAN IPv4
          <input
            className="mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-base"
            autoComplete="off"
            value={wan}
            onChange={(e) => setWan(e.target.value)}
          />
        </label>
        <p role="status" className="my-2 text-sm">
          {!wan
            ? ''
            : !address || address.family !== 4
              ? ja
                ? 'IPv4 を入力してください'
                : 'Enter an IPv4 address'
              : classify(address) === 'cgnat'
                ? ja
                  ? '共有アドレス帯です。CGNAT の可能性があります。'
                  : 'Shared address range. CGNAT is possible.'
                : classify(address) === 'private'
                  ? ja
                    ? 'プライベート IP です。上流にも NAT がある可能性があります。'
                    : 'Private IP. Another NAT may be upstream.'
                  : !rtc.publicIps.some((ip) => ip.includes('.'))
                    ? ja
                      ? 'STUN の IPv4 応答がありません。'
                      : 'No IPv4 STUN response.'
                    : rtc.publicIps.includes(wan.trim())
                      ? ja
                        ? 'STUN と同じアドレスです。'
                        : 'Same address as STUN.'
                      : ja
                        ? 'STUN と異なります。別経路や上流の NAT が考えられます。'
                        : 'Different from STUN. A different route or upstream NAT is possible.'}
        </p>
        <Footnote>
          {rtc.changed
            ? ja
              ? '同じ UDP 送信元で複数の外部アドレスまたはポートを観測しました。宛先依存の NAT の可能性があります。'
              : 'Different external endpoints for the same local UDP socket. Destination-dependent mapping is possible.'
            : ja
              ? 'NAT のマッピング方式を特定できる情報が不足しています。'
              : 'Insufficient evidence to classify the NAT mapping.'}
        </Footnote>
      </More>
      <SaveResult tool="webrtc" data={{comparable,additionalAddresses:leaked.length,changed:rtc.changed}}/>
      <div className="mt-5">
        <RunButton onClick={run} running={false} label={again} />
      </div>
    </>
  );
}
