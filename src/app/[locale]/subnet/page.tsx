import type { Metadata } from 'next';
import { getDictionary } from '@/i18n/dictionaries';
import { pageMetadata } from '@/i18n/metadata';
import { pageLocale } from '@/i18n/pageLocale';
import SubnetCalculator from '@/components/SubnetCalculator';
import { PageHeader } from '@/components/ui';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = getDictionary(locale);
  return pageMetadata(locale, '/subnet', t.subnet.title, t.subnet.short);
}

export default async function SubnetPage({ params }: Props) {
  const locale = await pageLocale(params);
  const t = getDictionary(locale);
  return (
    <>
      <PageHeader title={t.subnet.title} lead={t.subnet.lead} back={{ href: `/${locale}/lookup`, label: t.lookup.back }} />
      <SubnetCalculator t={t.subnet} common={t.common} scopes={t.connection.scopes} />
    </>
  );
}
