import Monitor from '@/components/ServerMonitor';
import { pageLocale } from '@/i18n/pageLocale';
import { pageMetadata } from '@/i18n/metadata';
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const l = await pageLocale(params);
  return {...pageMetadata(l,'/account',l==='ja'?'アカウント':'Account','Account'),robots:{index:false}};
}
export default function Page() {
  return <Monitor accountOnly />;
}
