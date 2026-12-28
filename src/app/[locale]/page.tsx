import type { Metadata } from 'next';
import { getDictionary } from '@/i18n/dictionaries';
import { pageMetadata } from '@/i18n/metadata';
import { pageLocale } from '@/i18n/pageLocale';
import ConnectionView from '@/components/ConnectionView';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await pageLocale(params);
  const { title, description } = getDictionary(locale).meta;
  return pageMetadata(locale, '', title, description);
}

export default async function ConnectionPage({ params }: Props) {
  const locale = await pageLocale(params);
  const t = getDictionary(locale);
  return <ConnectionView locale={locale} t={t.connection} common={t.common} me={t.me} lookup={t.lookup} />;
}
