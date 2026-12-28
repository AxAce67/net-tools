'use client';

import { useParams } from 'next/navigation';
import type { Locale } from './locales';

/** The page's language, for components deep in the tree that do not get it as a prop. */
export function useLocale(): Locale {
  return useParams<{ locale?: string }>()?.locale === 'en' ? 'en' : 'ja';
}
