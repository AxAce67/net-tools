import { Preferences } from '@/components/Preferences';
import { pageLocale } from '@/i18n/pageLocale';
import { pageMetadata } from '@/i18n/metadata';
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const l = await pageLocale(params);
  return pageMetadata(
    l,
    '/settings',
    l === 'ja' ? '設定' : 'Settings',
    l === 'ja' ? '表示・測定・オフライン利用' : 'Display, measurements and offline access',
  );
}
export default function Page() {
  return <Preferences />;
}
