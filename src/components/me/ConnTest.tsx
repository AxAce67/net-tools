'use client';

import { SaveResult } from '../lookup/SavedResults';
import { useEffect } from 'react';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { fill } from '@/i18n/text';
import { Checks, ErrorBox, Footnote, Hero, Waiting } from '../ui';
import { useKept } from '../useKept';
import { coloName, fetchTrace, usesWarp, type Trace } from './trace';

// What this connection to the site is made of, as Cloudflare saw it.

export default function ConnTest({ t, locale }: { t: Dictionary['me']['conn']; locale: Locale }) {
  const [trace, setTrace] = useKept<Trace | null | 'loading'>('conn', 'loading');
  useEffect(() => {
    void fetchTrace().then(setTrace);
  }, [setTrace]);

  if (trace === 'loading') return <Waiting label={t.running} />;
  if (!trace) return <ErrorBox message={t.failed} />;

  const http = trace.http ?? '';
  const tls = trace.tls ?? '';
  const kex = trace.kex ?? '';
  const quantumSafe = /mlkem|kyber/i.test(kex);
  const modern = tls === 'TLSv1.3' && /^http\/[23]$/.test(http);
  return (
    <>
      <Hero tone={modern ? 'good' : 'warn'}>{modern ? t.secure : t.outdated}</Hero>
      <Checks
        items={[
          {
            ok: http === 'http/3' ? true : http === 'http/2' ? 'info' : false,
            label: t.http,
            value: http === 'http/3' ? t.http3 : http === 'http/2' ? t.http2 : fill(t.httpOld, { version: http || '?' }),
          },
          { ok: tls === 'TLSv1.3' ? true : tls === 'TLSv1.2' ? null : false, label: t.tls, value: tls === 'TLSv1.3' ? t.tls13 : fill(t.tlsOld, { version: tls || '?' }) },
          { ok: quantumSafe ? true : 'info', label: t.kex, value: fill(quantumSafe ? t.kexPq : t.kexClassic, { kex: kex || '?' }) },
          { ok: trace.sni === 'encrypted' ? true : 'info', label: t.sni, value: trace.sni === 'encrypted' ? t.sniEncrypted : t.sniPlain },
          { label: t.colo, value: coloName(trace.colo, locale) },
          { label: t.warp, value: usesWarp(trace) ? t.warpOn : t.warpOff },
          ...(trace.gateway === 'on' ? [{ label: t.gateway, value: t.gatewayOn }] : []),
        ]}
      />
      <SaveResult tool="conn" data={{tls,http,kex,sni:trace.sni,colo:trace.colo,warp:usesWarp(trace)}}/>
      <Footnote>{t.note}</Footnote>
    </>
  );
}
