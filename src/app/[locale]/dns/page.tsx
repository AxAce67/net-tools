import type { Metadata } from 'next';
import { getDictionary } from '@/i18n/dictionaries';
import { pageMetadata } from '@/i18n/metadata';
import { pageLocale } from '@/i18n/pageLocale';
import DnsCheck from '@/components/DnsCheck';
import DnsSetup from '@/components/DnsSetup';
import { Card, CopyButton, Footnote, More, Table, TextSections } from '@/components/ui';

// The page for the public resolver dns.aki.sh (https://dns.aki.sh/
// redirects here).

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = getDictionary(locale).dns;
  return pageMetadata(locale, '/dns', t.title, t.lead);
}

const ADDRESSES = [
  ['doh', 'https://dns.aki.sh/dns-query'],
  ['dohAds', 'https://dns.aki.sh/dns-query/ads'],
  ['dot', 'dns.aki.sh'],
  ['doq', 'quic://dns.aki.sh'],
] as const;

export default async function DnsPage({ params }: Props) {
  const locale = await pageLocale(params);
  const all = getDictionary(locale);
  const t = all.dns;
  const copy = { copy: all.common.copy, copied: all.common.copied };
  return (
    <>
      <header className="mb-10">
        <p className="text-sm text-muted-foreground">{t.kicker}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">{t.title}</h1>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed">{t.lead}</p>
        <ul className="mt-6 grid gap-3 sm:grid-cols-3">
          {t.why.map((item) => (
            <li key={item.h} className="rounded-3xl bg-card p-5">
              <div className="text-sm font-semibold">{item.h}</div>
              <div className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{item.p}</div>
            </li>
          ))}
        </ul>
      </header>

      <Card title={t.check.title}>
        <div className="py-4">
          <DnsCheck t={t.check} regions={all.common.regions} locale={locale} />
        </div>
      </Card>

      <Card title={t.setup.title}>
        <div className="py-4">
          <DnsSetup t={t.setup} regions={all.common.regions} copy={copy} />
        </div>
      </Card>

      <Card title={t.addresses.title}>
        <Table
          columns={[t.addresses.kind, t.addresses.address, '']}
          mono={[1]}
          nowrap={[0, 2]}
          stack
          rows={ADDRESSES.map(([kind, address]) => [t.addresses[kind], address, <CopyButton key={kind} text={address} labels={copy} />])}
        />
        <Footnote>{t.addresses.note}</Footnote>
      </Card>

      <More label={t.more}>
        <TextSections sections={t.sections} />
      </More>
    </>
  );
}
