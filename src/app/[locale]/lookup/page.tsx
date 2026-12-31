import type { Metadata } from 'next';
import { getDictionary } from '@/i18n/dictionaries';
import { pageMetadata } from '@/i18n/metadata';
import { pageLocale } from '@/i18n/pageLocale';
import ToolFinder from '@/components/lookup/ToolFinder';
import { PageHeader } from '@/components/ui';
import { catalog } from '@/components/lookup/catalog';
type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = getDictionary(locale);
  return pageMetadata(locale, '/lookup', t.nav.tools, t.meta.description);
}

export default async function ToolsPage({ params, searchParams }: Props & { searchParams: Promise<{ category?: string }> }) {
  const locale = await pageLocale(params);
  const t = getDictionary(locale);
  const entries = catalog(t, locale);
  return (
    <>
      <PageHeader title={t.nav.tools} lead={t.lookup.finder.lead} />
      <ToolFinder category={(await searchParams).category} t={t.lookup} common={t.common} entries={entries} locale={locale} />
    </>
  );
}
