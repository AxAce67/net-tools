import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import type { Entry } from './ToolFinder';
import { ME_TESTS } from '../me/tests';
import { GUIDE_IDS } from './guides';
import { TOOLS, UTILITIES } from './tools';
export function catalog(t: Dictionary, locale: Locale): Record<string, Entry> {
  return Object.fromEntries(
    (
      [
        ...UTILITIES.map((id) => ({ id, href: `/${locale}/tools/${id}`, ...t.utilities[id] })),
        ...ME_TESTS.map((id) => ({ id, href: `/${locale}/me/${id}`, name: t.me[id].name, description: t.me[id].description })),
        ...GUIDE_IDS.map((id) => ({
          id,
          href: `/${locale}/guide/${id}`,
          name: t.lookup.guideLabels[id],
          description: t.lookup.guides[id].short,
        })),
        ...TOOLS.map((tool) => ({
          id: tool,
          href: `/${locale}/lookup/${tool}`,
          name: t.lookup.tools[tool].name,
          description: t.lookup.tools[tool].description,
        })),
        { id: 'mailheader', href: `/${locale}/mailheader`, name: t.mailheader.title, description: t.mailheader.description },
        ...(['certificate', 'dnssec', 'rpki'] as const).map((id) => ({
          id,
          href: `/${locale}/${id}`,
          name: t.nav[id],
          description: t.nav[`${id}Lead`],
        })),
        { id: 'transfer', href: `/${locale}/transfer`, name: t.nav.transfer, description: t.nav.transferLead },
        { id: 'subnet', href: `/${locale}/subnet`, name: t.nav.subnet, description: t.subnet.short },
      ] satisfies Entry[]
    ).map((entry) => [entry.id, entry]),
  );
}
