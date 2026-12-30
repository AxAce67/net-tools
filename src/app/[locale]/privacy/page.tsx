import type { Metadata } from 'next';
import { getDictionary } from '@/i18n/dictionaries';
import { pageMetadata } from '@/i18n/metadata';
import { pageLocale } from '@/i18n/pageLocale';
import { Card, PageHeader, Table, TextSections } from '@/components/ui';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = getDictionary(locale).privacy;
  return pageMetadata(locale, '/privacy', t.title, t.sections[0].p.join(' '));
}

export default async function PrivacyPage({ params }: Props) {
  const locale = await pageLocale(params);
  const t = getDictionary(locale).privacy;
  return (
    <>
      <PageHeader title={t.title} />
      <Card title={locale === 'ja' ? '診断時の主な通信先' : 'Main diagnostic requests'}>
        <Table stack columns={locale === 'ja' ? ['機能', '送信元', '送信内容', '送信先'] : ['Tool', 'From', 'Data', 'Destination']}
          rows={locale === 'ja' ? [
            ['DNS', 'サーバー', '照会する名前', 'Cloudflare・Google・NextDNS・Quad9 等'],
            ['世界測定', 'サーバー', '指定した対象', 'Globalping（実行時のみ）'],
            ['時刻', '大阪', 'NTP の時刻情報', 'シンガポール・米国'],
            ['WebRTC / VPN', 'ブラウザ', '接続元 IP', 'Cloudflare・Google'],
            ['DNSSEC', 'サーバー', '照会する名前と上位の名前', 'Google Public DNS'],
            ['RPKI', 'サーバー', 'IP または CIDR と AS 番号', 'RIPEstat'],
            ['証明書ビューア・転送時間・ヘッダー解析', 'ブラウザ', '入力内容', '端末内で処理'],
          ] : [
            ['DNS', 'Server', 'Query name', 'Cloudflare, Google, NextDNS, Quad9 and others'],
            ['Worldwide tests', 'Server', 'Target', 'Globalping (on request)'],
            ['Clock', 'Osaka', 'NTP timestamps', 'Singapore and US'],
            ['WebRTC / VPN', 'Browser', 'Source IP', 'Cloudflare and Google'],
            ['DNSSEC', 'Server', 'Domain and ancestor names', 'Google Public DNS'],
            ['RPKI', 'Server', 'IP or prefix and origin AS', 'RIPEstat'],
            ['Certificates / transfer time / headers', 'Browser', 'Input', 'Processed locally'],
          ]} />
      </Card>
      <TextSections sections={t.sections} />
    </>
  );
}
