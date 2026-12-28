import type { Metadata } from 'next';
import { getDictionary } from '@/i18n/dictionaries';
import { pageMetadata } from '@/i18n/metadata';
import { pageLocale } from '@/i18n/pageLocale';
import ToolFinder, { type Entry } from '@/components/lookup/ToolFinder';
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
      ...TOOLS.map((tool) => ({ id: tool, href: `/${locale}/lookup/${tool}`, name: t.lookup.tools[tool].name, description: t.lookup.tools[tool].description })),
      { id: 'mailheader', href: `/${locale}/mailheader`, name: t.mailheader.title, description: t.mailheader.description },
      { id: 'subnet', href: `/${locale}/subnet`, name: t.nav.subnet, description: t.subnet.short },
    ] satisfies Entry[]).map((entry) => [entry.id, entry]),
  );
  return (
    <>
      <div className="mb-7 text-center">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t.nav.tools}</h1>
        <p className="mt-2 text-muted-foreground">{t.lookup.finder.lead}</p>
      </div>
      <ToolFinder t={t.lookup} common={t.common} entries={entries} locale={locale} />
    </>
  );
}
