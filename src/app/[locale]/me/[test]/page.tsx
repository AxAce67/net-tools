import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LOCALES, isLocale } from '@/i18n/locales';
import { getDictionary } from '@/i18n/dictionaries';
import { pageMetadata } from '@/i18n/metadata';
import { ME_TESTS, isMeTest } from '@/components/me/tests';
import WebRtcTest from '@/components/me/WebRtcTest';
import PortTest from '@/components/me/PortTest';
import LatencyTest from '@/components/me/LatencyTest';
import SpeedTest from '@/components/me/SpeedTest';
import DnsLeakTest from '@/components/me/DnsLeakTest';
import ConnTest from '@/components/me/ConnTest';
import VpnTest from '@/components/me/VpnTest';
import { PageHeader } from '@/components/ui';

type Props = { params: Promise<{ locale: string; test: string }> };

export function generateStaticParams() {
  return LOCALES.flatMap((locale) => ME_TESTS.map((test) => ({ locale, test })));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, test } = await params;
  if (!isLocale(locale) || !isMeTest(test)) return {};
  const t = getDictionary(locale).me[test];
  return pageMetadata(locale, `/me/${test}`, t.name, t.description);
}

export default async function MeTestPage({ params }: Props) {
  const { locale, test } = await params;
  if (!isLocale(locale) || !isMeTest(test)) notFound();
  const t = getDictionary(locale);
  return (
    <>
      <PageHeader title={t.me[test].name} lead={t.me[test].description} back={{ href: `/${locale}`, label: t.nav.connection }} />
      {test === 'speed' && <SpeedTest t={t.me.speed} regions={t.common.regions} locale={locale} />}
      {test === 'latency' && <LatencyTest t={t.me.latency} regions={t.common.regions} />}
      {test === 'conn' && <ConnTest t={t.me.conn} locale={locale} />}
      {test === 'vpn' && <VpnTest t={t.me.vpn} locale={locale} />}
      {test === 'dnsleak' && <DnsLeakTest t={t.me.dnsleak} regions={t.common.regions} locale={locale} />}
      {test === 'webrtc' && <WebRtcTest t={t.me.webrtc} locale={locale} />}
      {test === 'port' && <PortTest t={t.me.port} errors={t.lookup.errors} />}
    </>
  );
}
