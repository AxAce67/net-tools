import Link from 'next/link';
import type { Metadata } from 'next';
import { getDictionary } from '@/i18n/dictionaries';
import { pageMetadata } from '@/i18n/metadata';
import { pageLocale } from '@/i18n/pageLocale';
import DnsCheck from '@/components/DnsCheck';
import DnsSetup from '@/components/DnsSetup';
import { Card, Checks, CopyButton, Footnote, More, PageHeader, Table, TextSections } from '@/components/ui';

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
      <PageHeader title={t.title} lead={t.lead} />
      <div className="mb-5">
        <Checks items={t.why.map((item) => ({ ok: true, label: item.h, value: item.p }))} />
      </div>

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

      <Footnote>
        <Link href={`/${locale}/me/dnsleak`}>{all.me.dnsleak.name} →</Link>{' '}
        {locale === 'ja' ? '設定後に問い合わせ先を確認できます。暗号化方式は端末の設定でも確認してください。' : 'After setup, verify the resolver here and the encryption mode in your device settings.'}
      </Footnote>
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

      <div className="mt-8">
        <More label={t.more}>
          <TextSections sections={t.sections} />
        </More>
      </div>
    </>
  );
}
