'use client';

import Link from 'next/link';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { useLocale } from '@/i18n/useLocale';
import { PageHeader } from './ui';

type Texts = Dictionary['notFound'] & { links: Dictionary['nav'] };

export default function NotFoundView({ texts }: { texts: Record<Locale, Texts> }) {
  const locale = useLocale();
  const t = texts[locale];
  return (
    <>
      <PageHeader title={t.title} lead={t.lead} />
      <p className="flex flex-wrap gap-x-6 gap-y-2">
        <Link href={`/${locale}`}>{t.links.connection}</Link>
        <Link href={`/${locale}/lookup`}>{t.links.tools}</Link>
      </p>
    </>
  );
}
