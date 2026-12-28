'use client';

import { useEffect, type ReactNode } from 'react';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Region } from '@/lib/agents';
import { AKI_DNS_SITES } from '@/lib/akiDns';
import { CopyButton, pill } from './ui';
import { useKept } from './useKept';

// Setup steps, one device at a time. The tab for the visitor's own
// device is picked from the user agent after loading.

type T = Dictionary['dns']['setup'];
type Device = keyof T['tabs'];
const DEVICES: Device[] = ['iphone', 'mac', 'android', 'windows', 'chrome', 'firefox'];

function guess(): Device {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iphone';
  if (/Android/.test(ua)) return 'android';
  if (/Firefox\//.test(ua)) return 'firefox';
  if (/Macintosh/.test(ua)) return 'mac';
  if (/Windows/.test(ua)) return 'windows';
  return 'chrome';
}

export default function DnsSetup({ t, regions, copy }: { t: T; regions: Record<Region, string>; copy: { copy: string; copied: string } }) {
  const [chosen, setDevice] = useKept<Device | null>('dns:device', null);
  useEffect(() => setDevice((current) => current ?? guess()), [setDevice]);
  const device = chosen ?? 'iphone';

  const code = (text: string) => (
    <span className="inline-flex flex-wrap items-baseline gap-x-3">
      <code className="break-all font-mono text-[13px]">{text}</code>
      <CopyButton text={text} labels={copy} />
    </span>
  );
  const tokens: Record<string, ReactNode> = {
    profiles: (
      <>
        <a href="/profiles/aki-dns.mobileconfig" download>
          {t.plain}
        </a>
        {' · '}
        <a href="/profiles/aki-dns-ads.mobileconfig" download>
          {t.ads}
        </a>
      </>
    ),
    host: code('dns.aki.sh'),
    doh: (
      <>
        {code('https://dns.aki.sh/dns-query')}
        <span className="block text-[13px] text-muted-foreground">{t.dohAds}</span>
      </>
    ),
    ip: (
      <span className="block">
        {AKI_DNS_SITES.map((s) => (
          <span key={s.site} className="mr-4 inline-block whitespace-nowrap">
            <code className="font-mono text-[13px]">{s.ips[0]}</code> <span className="text-muted-foreground">{regions[s.site]}</span>
          </span>
        ))}
      </span>
    ),
  };
  const render = (line: string) =>
    line.split(/(\{\w+\})/).map((part, i) => {
      const token = /^\{(\w+)\}$/.exec(part)?.[1];
      return token && token in tokens ? <span key={i}>{tokens[token]}</span> : part;
    });

  return (
    <>
      <div role="tablist" className="flex flex-wrap gap-2">
        {DEVICES.map((d) => (
          <button
            key={d}
            type="button"
            role="tab"
            aria-selected={d === device}
            onClick={() => setDevice(d)}
            className={pill(d === device, true)}
          >
            {t.tabs[d]}
          </button>
        ))}
      </div>
      <ol className="mt-4">
        {t.steps[device].map((line, i) => (
          <li key={i} className="flex gap-4 border-b border-border py-2.5 text-[15px] last:border-b-0">
            <span className="w-4 shrink-0 text-right font-mono text-muted-foreground">{i + 1}</span>
            <span className="min-w-0 break-words leading-relaxed">{render(line)}</span>
          </li>
        ))}
      </ol>
      {t.notes[device] && <p className="mt-3 text-[13px] text-muted-foreground">{t.notes[device]}</p>}
    </>
  );
}
