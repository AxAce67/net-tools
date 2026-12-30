import Developers from '@/components/Developers';
import { pageLocale } from '@/i18n/pageLocale';
import { pageMetadata } from '@/i18n/metadata';
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const l = await pageLocale(params);
  return pageMetadata(l, '/developers', l === 'ja' ? '開発者向け' : 'Developers', 'API v1 · OpenAPI · CLI');
}
export default function Page() {
  return <Developers />;
}
