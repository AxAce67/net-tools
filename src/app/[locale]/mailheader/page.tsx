import type { Metadata } from 'next';
import { getDictionary } from '@/i18n/dictionaries';
import { pageMetadata } from '@/i18n/metadata';
import { pageLocale } from '@/i18n/pageLocale';
import MailHeaderTool from '@/components/MailHeaderTool';
import { ToolFrame } from '@/components/Frame';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = getDictionary(locale).mailheader;
  return pageMetadata(locale, '/mailheader', t.title, t.description);
}

export default async function MailHeaderPage({ params }: Props) {
  const locale = await pageLocale(params);
  const t = getDictionary(locale);
  return (
    <ToolFrame tool="mailheader" title={t.mailheader.title} lead={t.mailheader.description} t={t.lookup} names={{ mailheader: t.mailheader.title, subnet: t.nav.subnet, transfer: t.nav.transfer }} locale={locale}>
      <MailHeaderTool t={t.mailheader} locale={locale} />
    </ToolFrame>
  );
}
