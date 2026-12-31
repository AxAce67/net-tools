import Link from 'next/link';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';

// The end of every page: what this site is, where else to go, and the credits
// that the location databases ask for (the GeoLite EULA requires its sentence).

const LINK = 'inline-flex min-h-9 items-center text-foreground';

export default function Footer({ t, locale }: { t: Dictionary; locale: Locale }) {
  const f = t.footer;
  const ja = locale === 'ja';
  return (
    <footer className="border-t border-border text-sm text-muted-foreground">
      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-8">
        <nav aria-label={f.about} className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <Link className={LINK} href={`/${locale}/status`}>
            {ja ? '稼働状況' : 'Status'}
          </Link>
          <Link className={LINK} href={`/${locale}/dns`}>
            {t.dns.link}
          </Link>
          <Link className={LINK} href={`/${locale}/developers`}>
            {ja ? '開発者向け' : 'Developers'}
          </Link>
          <Link className={LINK} href={`/${locale}/privacy`}>
            {t.privacy.link}
          </Link>
          <a className={LINK} href="https://github.com/AxAce67/net-tools">
            GitHub
          </a>
          <a className={LINK + ' sm:ml-auto'} href="https://aki.sh">
            {f.by}
          </a>
        </nav>
        <p className="mt-3 text-xs leading-relaxed">
          {f.geo}
          <a href="https://db-ip.com" rel="noopener">
            IP Geolocation by DB-IP
          </a>{' '}
          (CC BY 4.0)
          {' · '}
          This product includes GeoLite Data created by MaxMind, available from{' '}
          <a href="https://www.maxmind.com" rel="noopener">
            maxmind.com
          </a>
        </p>
      </div>
    </footer>
  );
}
