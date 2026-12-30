import { toolNames } from '@/i18n/toolNames';
import type { Metadata } from 'next';
import { getDictionary } from '@/i18n/dictionaries';
import { pageMetadata } from '@/i18n/metadata';
import { pageLocale } from '@/i18n/pageLocale';
import CertificateViewer from '@/components/CertificateViewer';
import { ToolFrame } from '@/components/Frame';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = getDictionary(locale);
  return pageMetadata(locale, '/certificate', t.nav.certificate, t.nav.certificateLead);
}

export default async function CertificatePage({ params }: Props) {
  const locale = await pageLocale(params);
  const t = getDictionary(locale);
  return (
    <ToolFrame
      tool="certificate"
      title={t.nav.certificate}
      lead={t.nav.certificateLead}
      t={t.lookup}
      names={toolNames(t)}
      locale={locale}
    >
      <CertificateViewer />
    </ToolFrame>
  );
}
