import { toolNames } from '@/i18n/toolNames';
import type { Metadata } from 'next';
import { getDictionary } from '@/i18n/dictionaries';
import { pageMetadata } from '@/i18n/metadata';
import { pageLocale } from '@/i18n/pageLocale';
import TrustLookup from '@/components/TrustLookup';
import { ToolFrame } from '@/components/Frame';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = getDictionary(locale);
  return pageMetadata(locale, '/rpki', t.nav.rpki, t.nav.rpkiLead);
}

export default async function RpkiPage({ params }: Props) {
  const locale = await pageLocale(params);
  const t = getDictionary(locale);
  return (
    <ToolFrame
      tool="rpki"
      title={t.nav.rpki}
      lead={t.nav.rpkiLead}
      t={t.lookup}
      names={toolNames(t)}
      locale={locale}
    >
      <TrustLookup kind="rpki" />
    </ToolFrame>
  );
}
