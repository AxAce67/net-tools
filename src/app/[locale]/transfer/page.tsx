import type { Metadata } from 'next';
import { getDictionary } from '@/i18n/dictionaries';
import { pageMetadata } from '@/i18n/metadata';
import { pageLocale } from '@/i18n/pageLocale';
import TransferCalculator from '@/components/TransferCalculator';
import { ToolFrame } from '@/components/Frame';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = getDictionary(locale);
  return pageMetadata(locale, '/transfer', t.nav.transfer, t.nav.transferLead);
}

export default async function TransferPage({ params }: Props) {
  const locale = await pageLocale(params);
  const t = getDictionary(locale);
  return (
    <ToolFrame
      tool="transfer"
      title={t.nav.transfer}
      lead={t.nav.transferLead}
      t={t.lookup}
      names={{ mailheader: t.mailheader.title, subnet: t.nav.subnet, transfer: t.nav.transfer }}
      locale={locale}
    >
      <TransferCalculator />
    </ToolFrame>
  );
}
