import Monitor from '@/components/Monitor';
import { pageLocale } from '@/i18n/pageLocale';
import { pageMetadata } from '@/i18n/metadata';
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const l = await pageLocale(params);
  return pageMetadata(l, '/monitor', l === 'ja' ? 'モニター' : 'Monitor', 'DNS · TLS · WHOIS · RTT');
}
export default function Page() {
  return <Monitor />;
}
