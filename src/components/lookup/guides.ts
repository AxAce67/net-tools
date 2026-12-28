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
  if (step === 'mailheader') return `/${locale}/mailheader`;
  return `/${locale}/lookup/${step}?${new URLSearchParams({ ...(query ? { q: query } : {}), guide })}`;
}

/** What comes after `step`, or null at the end. */
export function nextStep(guide: Guide, step: string): Tool | 'mailheader' | null {
  const steps: readonly (Tool | 'mailheader')[] = GUIDES[guide];
  const at = steps.findIndex((s) => s === step);
  return at < 0 ? null : (steps[at + 1] ?? null);
}
