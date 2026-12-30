import { parseAddress } from '../../lib/ip.ts';
import type { Tool } from './tools.ts';

/** Problems people arrive with, and the tools that find the cause, in the order worth asking. */
export const GUIDES = {
  site: ['http', 'dns', 'ssl', 'ping'],
  receive: ['mail', 'dns', 'whois'],
  junk: ['mail', 'blacklist', 'mailheader'],
  moved: ['propagation', 'dns', 'ssl', 'mail'],
  owner: ['whois', 'ipinfo', 'bgp'],
} as const satisfies Record<string, readonly (Tool | 'mailheader')[]>;

export type Guide = keyof typeof GUIDES;
export const GUIDE_IDS = Object.keys(GUIDES) as Guide[];

export function isGuide(value: string | null): value is Guide {
  return value !== null && Object.hasOwn(GUIDES, value);
}

/** The page of one step; the tool's own page learns which guide it is part of, to offer the next step. */
export function stepHref(locale: string, guide: Guide, step: Tool | 'mailheader', query: string): string {
  if (guide === 'owner' && step === 'bgp' && query && !parseAddress(query) && !/^AS\d+$/i.test(query)) {
    return stepHref(locale, guide, 'ipinfo', query);
  }
  if (step === 'mailheader') return `/${locale}/mailheader`;
  return `/${locale}/lookup/${step}?${new URLSearchParams({ ...(query ? { q: query } : {}), guide })}`;
}

/** What comes after `step`, or null at the end. */
export function nextStep(guide: Guide, step: string): Tool | 'mailheader' | null {
  const steps: readonly (Tool | 'mailheader')[] = GUIDES[guide];
  const at = steps.findIndex((s) => s === step);
  return at < 0 ? null : (steps[at + 1] ?? null);
}

type WebFinding = { error?: string; status?: number; redirected?: boolean; challenged?: boolean };

/** An HTTP response proves reachability from this probe, even for a 4xx or 5xx. */
export function webAction({ error, status, redirected, challenged }: WebFinding) {
  if (error) {
    if (['unknown_name', 'dnssec_broken', 'dns_failed', 'no_address'].includes(error)) return 'dns';
    if (error === 'certificate_invalid') return 'ssl';
    if (error === 'connect_failed') return 'ping';
    return null;
  }
  if (redirected) return 'redirect';
  if (challenged) return 'challenge';
  if (status && status >= 500) return 'server';
  if (status && status >= 400) return 'request';
  return null;
}

export function detailFor(id: string, section: string): Tool {
  if (['https', 'certDays', 'tls13', 'oldTls'].includes(id)) return 'ssl';
  if (['redirect', 'hsts', 'headers', 'securityTxt'].includes(id)) return 'http';
  if (['ipv6', 'mxIpv6', 'nsIpv6'].includes(id)) return 'ipv6';
  return section === 'mail' ? 'mail' : 'dns';
}
