import type { Metadata } from 'next';
import { getDictionary } from '@/i18n/dictionaries';
import { pageMetadata } from '@/i18n/metadata';
import { pageLocale } from '@/i18n/pageLocale';
import SubnetCalculator from '@/components/SubnetCalculator';
import { ToolFrame } from '@/components/Frame';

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
    <ToolFrame tool="subnet" title={t.subnet.title} lead={t.subnet.lead} t={t.lookup} names={{ mailheader: t.mailheader.title, subnet: t.nav.subnet, transfer: t.nav.transfer }} locale={locale}>
      <SubnetCalculator t={t.subnet} common={t.common} scopes={t.connection.scopes} />
    </ToolFrame>
  );
}
