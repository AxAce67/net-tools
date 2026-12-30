import Developers from '@/components/Developers';
import { notFound } from 'next/navigation';
import { methods, type Method } from '@/lib/publicApi';
import { docs } from '@/lib/apiDocs';
import { pageLocale } from '@/i18n/pageLocale';
import { pageMetadata } from '@/i18n/metadata';
type Props = { params: Promise<{ locale: string; method: string }> };
export function generateStaticParams() {
  return Object.keys(methods).map((method) => ({ method }));
}
async function endpoint(params: Props['params']) {
  const { method } = await params;
  if (!Object.hasOwn(methods, method)) notFound();
  return method as Method;
}
export async function generateMetadata({ params }: Props) {
  const locale = await pageLocale(params),
    method = await endpoint(params);
  const info = docs[method];
  return pageMetadata(locale, '/developers/' + method, info[locale === 'ja' ? 0 : 1] + ' API', info[locale === 'ja' ? 2 : 3]);
}
export default async function Page({ params }: Props) {
  const method = await endpoint(params);
  return <Developers key={method} method={method} />;
}
