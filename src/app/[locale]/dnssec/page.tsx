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
  return pageMetadata(locale, '/dnssec', t.nav.dnssec, t.nav.dnssecLead);
}

export default async function DnssecPage({ params }: Props) {
  const locale = await pageLocale(params);
  const t = getDictionary(locale);
  return (
    <ToolFrame
      tool="dnssec"
      title={t.nav.dnssec}
      lead={t.nav.dnssecLead}
      t={t.lookup}
      names={toolNames(t)}
      locale={locale}
    >
      <TrustLookup kind="dnssec" />
    </ToolFrame>
  );
}
