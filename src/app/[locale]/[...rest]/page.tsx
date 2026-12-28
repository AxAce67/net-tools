import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getDictionary } from '@/i18n/dictionaries';
import { pageLocale } from '@/i18n/pageLocale';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${getDictionary(await pageLocale(params)).notFound.title} — net.aki.sh` };
}

// Any address without a page: shows not-found.tsx inside the site's frame.
export default function UnknownPage() {
  notFound();
}
