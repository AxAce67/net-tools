import ServerMonitor from '@/components/ServerMonitor';
import { pageLocale } from '@/i18n/pageLocale';
import { pageMetadata } from '@/i18n/metadata';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const l = await pageLocale(params);
  return pageMetadata(l, '/monitor/server', l === 'ja' ? '常時監視' : 'Continuous monitoring', 'HTTPS · DNS · TLS · WHOIS');
}
export default function Page() {
  return <ServerMonitor />;
}
