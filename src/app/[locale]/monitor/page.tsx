import Monitor from '@/components/ServerMonitor';
import { pageLocale } from '@/i18n/pageLocale';
import { pageMetadata } from '@/i18n/metadata';
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const l = await pageLocale(params);
  return pageMetadata(l, '/monitor', l === 'ja' ? 'モニター' : 'Monitor', 'HTTPS · DNS · TLS · Uptime');
}
export default function Page() {
  return <Monitor />;
}
