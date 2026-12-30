import { kindOf } from '@/lib/query';
import { toolsFor } from './tools';
import { search } from './finder';
import type { Entry } from './ToolFinder';
export function suggestions(entries: Record<string, Entry>, text: string, locale: string) {
  const target = encodeURIComponent(text);
  const fitting =
    kindOf(text) === 'cidr'
      ? [{ ...entries.subnet, href: `/${locale}/subnet?q=${target}` }]
      : toolsFor(text).map((tool) => ({ ...entries[tool], href: `/${locale}/lookup/${tool}?q=${target}` }));
  const kind = kindOf(text);
  const extra = kind === 'domain' ? 'dnssec' : kind === 'ip' || kind === 'cidr' ? 'rpki' : null;
  if (extra) fitting.push({ ...entries[extra], href: `/${locale}/${extra}?q=${target}` });
  const ids =
    kind === 'cidr'
      ? ['range', 'aggregate', 'overlap']
      : kind === 'domain'
        ? ['resolvers', 'delegation', 'idn','expiry']
        : kind === 'ip' && text.includes(':')
          ? ['ipv6format']
          : [];
  for (const id of ids) fitting.push({ ...entries[id], href: entries[id].href + '?q=' + target });
  return fitting.length ? fitting : search(Object.values(entries), text);
}
