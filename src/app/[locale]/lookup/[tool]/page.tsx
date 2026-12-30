import type { Metadata } from 'next';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { LOCALES, isLocale } from '@/i18n/locales';
import { getDictionary } from '@/i18n/dictionaries';
import { pageMetadata } from '@/i18n/metadata';
import LookupTool from '@/components/lookup/LookupTool';
import { TOOLS, isTool } from '@/components/lookup/tools';

type Props = { params: Promise<{ locale: string; tool: string }> };

export function generateStaticParams() {
  return LOCALES.flatMap((locale) => TOOLS.map((tool) => ({ locale, tool })));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, tool } = await params;
  if (!isLocale(locale) || !isTool(tool)) return {};
  const t = getDictionary(locale).lookup.tools[tool];
  return pageMetadata(locale, `/lookup/${tool}`, t.name, t.description);
}

export default async function ToolPage({ params }: Props) {
  const { locale, tool } = await params;
  if (!isLocale(locale) || !isTool(tool)) notFound();
  const t = getDictionary(locale);
  return (
    <Suspense>
      <LookupTool tool={tool} locale={locale} t={t.lookup} common={t.common} names={{ mailheader: t.mailheader.title, subnet: t.nav.subnet, transfer: t.nav.transfer }} />
    </Suspense>
  );
}
