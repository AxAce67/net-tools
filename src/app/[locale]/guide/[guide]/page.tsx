import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LOCALES, isLocale } from '@/i18n/locales';
import { getDictionary } from '@/i18n/dictionaries';
import { pageMetadata } from '@/i18n/metadata';
import GuideView from '@/components/lookup/GuideView';
import { GUIDE_IDS, isGuide } from '@/components/lookup/guides';

type Props = { params: Promise<{ locale: string; guide: string }> };

export function generateStaticParams() {
  return LOCALES.flatMap((locale) => GUIDE_IDS.map((guide) => ({ locale, guide })));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, guide } = await params;
  if (!isLocale(locale) || !isGuide(guide)) return {};
  const t = getDictionary(locale).lookup.guides[guide];
  return pageMetadata(locale, `/guide/${guide}`, t.name, t.lead);
}

export default async function GuidePage({ params }: Props) {
  const { locale, guide } = await params;
  if (!isLocale(locale) || !isGuide(guide)) notFound();
  const t = getDictionary(locale);
  return <GuideView guide={guide} t={t.lookup} common={t.common} locale={locale} mailheader={t.mailheader.title} />;
}
