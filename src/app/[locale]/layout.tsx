import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import Script from 'next/script';
import { LOCALES } from '@/i18n/locales';
import { getDictionary } from '@/i18n/dictionaries';
import { pageLocale } from '@/i18n/pageLocale';
import AppShell from '@/components/AppShell';
import { THEME_SCRIPT } from '@/components/themeScript';
import '../globals.css';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

// Titles, descriptions and preview images are set by each page (src/i18n/metadata.ts).
export const metadata: Metadata = { metadataBase: new URL('https://net.aki.sh') };

export default async function LocaleLayout({ children, params }: Props) {
  const locale = await pageLocale(params);
  const t = getDictionary(locale);

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body suppressHydrationWarning>
        <Script
          src="https://analytics.aki.sh/script.js"
          data-website-id="a2998512-9c2e-4a62-8aaf-93b3f2a64c0c"
          data-domains="net.aki.sh"
          data-exclude-search="true"
          data-exclude-hash="true"
          strategy="afterInteractive"
        />
        <AppShell
          locale={locale}
          nav={t.nav}
          footer={
            <>
              <p>
                {t.footer.geo}
                <a href="https://db-ip.com" rel="noopener">IP Geolocation by DB-IP</a> (CC BY 4.0)
                {' · '}
                This product includes GeoLite Data created by MaxMind, available from{' '}
                <a href="https://www.maxmind.com" rel="noopener">
                  maxmind.com
                </a>
              </p>
              <p className="mt-1">
                {t.footer.by}
                <a href="https://aki.sh">aki.sh</a>
                {' · '}
                <Link href={`/${locale}/dns`}>{t.dns.link}</Link>
                {' · '}
                <Link href={`/${locale}/privacy`}>{t.privacy.link}</Link>
              </p>
            </>
          }
        >
          {children}
        </AppShell>
      </body>
    </html>
  );
}
