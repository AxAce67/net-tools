import Link from 'next/link';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';

// The end of every page: what this site is, where else to go, and the credits
// that the location databases ask for (the GeoLite EULA requires its sentence).

const LINK = 'inline-flex min-h-9 items-center text-foreground';

export default function Footer({ t, locale }: { t: Dictionary; locale: Locale }) {
  const f = t.footer;
  const groups = [
    {
      title: f.use,
      links: [
        { href: `/${locale}`, label: t.nav.connection },
        { href: `/${locale}/lookup`, label: t.nav.tools },
        { href: '/' + locale + '/monitor', label: locale === 'ja' ? 'モニター' : 'Monitor' },
        { href: '/' + locale + '/account', label: locale === 'ja' ? 'アカウント' : 'Account' },
        { href: '/' + locale + '/developers', label: locale === 'ja' ? '開発者向け' : 'Developers' },
        { href: '/' + locale + '/settings', label: locale === 'ja' ? '設定' : 'Settings' },
        { href: `/${locale}/dns`, label: t.dns.link },
      ],
    },
    {
      title: f.about,
      links: [
        { href: '/' + locale + '/status', label: locale === 'ja' ? 'サービス稼働状況' : 'Service status' },
        { href: '/' + locale + '/status?view=network', label: locale === 'ja' ? '測定ネットワーク' : 'Measurement network' },
        { href: `/${locale}/privacy`, label: t.privacy.link },
        { href: 'https://github.com/AxAce67/net-tools', label: f.code },
        { href: 'https://aki.sh', label: f.by },
      ],
    },
  ];
  return (
    <footer className="border-t border-border text-sm text-muted-foreground">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-8 sm:py-10">
        <div className="grid gap-x-10 gap-y-7 md:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <p className="text-base font-semibold tracking-tight text-foreground">net.aki.sh</p>
            <p className="mt-1.5 max-w-md">{f.lead}</p>
            <p className="mt-3">
              {f.terminal}{' '}
              <code className="whitespace-nowrap rounded-md bg-muted px-1.5 py-0.5 font-mono text-[13px] text-foreground">
                curl net.aki.sh/help
              </code>
            </p>
          </div>
          <div className="grid grid-cols-2 gap-x-6 sm:gap-x-16">
            {groups.map((group) => (
              <nav key={group.title} aria-label={group.title}>
                <p className="mb-1 text-[13px]">{group.title}</p>
                <ul>
                  {group.links.map(({ href, label }) => (
                    <li key={href}>
                      {href.startsWith('/') ? (
                        <Link href={href} className={LINK}>
                          {label}
                        </Link>
                      ) : (
                        <a href={href} rel="noopener" className={LINK}>
                          {label}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>
        <p className="mt-7 border-t border-border pt-5 text-[13px] leading-relaxed">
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
