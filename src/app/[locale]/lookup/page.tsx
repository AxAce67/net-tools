import type { Metadata } from 'next';
import { getDictionary } from '@/i18n/dictionaries';
import { pageMetadata } from '@/i18n/metadata';
import { pageLocale } from '@/i18n/pageLocale';
import ToolFinder, { type Entry } from '@/components/lookup/ToolFinder';
import { PageHeader } from '@/components/ui';
import { ME_TESTS } from '@/components/me/tests';
import { GUIDE_IDS } from '@/components/lookup/guides';
import { TOOLS } from '@/components/lookup/tools';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = getDictionary(locale);
  return pageMetadata(locale, '/lookup', t.nav.tools, t.meta.description);
}

export default async function ToolsPage({ params }: Props) {
  const locale = await pageLocale(params);
  const t = getDictionary(locale);
  const entries = Object.fromEntries(
    ([
      ...ME_TESTS.map(id => ({id, href: `/${locale}/me/${id}`, name: t.me[id].name, description: t.me[id].description})),
      ...GUIDE_IDS.map(id => ({id, href: `/${locale}/guide/${id}`, name: t.lookup.guideLabels[id], description: t.lookup.guides[id].short})),
      ...TOOLS.map((tool) => ({ id: tool, href: `/${locale}/lookup/${tool}`, name: t.lookup.tools[tool].name, description: t.lookup.tools[tool].description })),
      { id: 'mailheader', href: `/${locale}/mailheader`, name: t.mailheader.title, description: t.mailheader.description },
      ...(['certificate','dnssec','rpki'] as const).map(id=>({id,href:`/${locale}/${id}`,name:t.nav[id],description:t.nav[`${id}Lead`]})),
      { id: 'transfer', href: `/${locale}/transfer`, name: t.nav.transfer, description: t.nav.transferLead },
      { id: 'subnet', href: `/${locale}/subnet`, name: t.nav.subnet, description: t.subnet.short },
    ] satisfies Entry[]).map((entry) => [entry.id, entry]),
  );
  return (
    <>
      <PageHeader title={t.nav.tools} lead={t.lookup.finder.lead} />
      <ToolFinder t={t.lookup} common={t.common} entries={entries} locale={locale} />
    </>
  );
}
