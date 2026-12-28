import type { Metadata } from 'next';
import { getDictionary } from '@/i18n/dictionaries';
import { pageMetadata } from '@/i18n/metadata';
import { pageLocale } from '@/i18n/pageLocale';
import { TextSections } from '@/components/ui';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = getDictionary(locale).privacy;
  return pageMetadata(locale, '/privacy', t.title, t.sections[0].p.join(' '));
}

export default async function PrivacyPage({ params }: Props) {
  const locale = await pageLocale(params);
  const t = getDictionary(locale).privacy;
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">{t.title}</h1>
      <div className="mt-10">
        <TextSections sections={t.sections} />
      </div>
    </>
  );
}
