import type { Metadata } from 'next';
import type { Locale } from './locales.ts';

/**
 * What search engines need about one page. The canonical address has no query, so results
 * (`?q=example.com`) count as the tool's own page; the languages point at the same page, not the top.
 * `path` starts after the locale: '' for the top page, '/lookup/dns' for a tool. The site's name is
 * added to every title but the top page's, which has it already.
 */
export function pageMetadata(locale: Locale, path: string, name: string, description: string): Metadata {
  const title = path ? `${name} — net.aki.sh` : name;
  const url = `/${locale}${path}`;
  // Setting openGraph here drops the image the pages would inherit from the layout, so it is named again.
  const images = [{ url: `/${locale}/opengraph-image`, width: 1200, height: 630 }];
  return {
    title,
    description,
    alternates: { canonical: url, languages: { ja: `/ja${path}`, en: `/en${path}`, 'x-default': `/en${path}` } },
    openGraph: { title, description, url, siteName: 'net.aki.sh', type: 'website', locale: locale === 'ja' ? 'ja_JP' : 'en_US', images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}
