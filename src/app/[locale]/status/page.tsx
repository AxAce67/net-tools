import Link from 'next/link';
import PlatformHealth from '@/components/PlatformHealth';
import PublicStatus from '@/components/PublicStatus';
import Observatory from '@/components/Observatory';
import { pageMetadata } from '@/i18n/metadata';
import { pageLocale } from '@/i18n/pageLocale';
type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ site?: string | string[]; view?: string }> };
export async function generateMetadata({ params, searchParams }: Props) {
  const locale = await pageLocale(params),
    ja = locale === 'ja';
  const { site, view } = await searchParams;
  if (site !== undefined)
    return { title: ja ? '稼働状況 — net.aki.sh' : 'Service status — net.aki.sh', robots: { index: false, follow: false } };
  const network = view === 'network';
  return pageMetadata(
    locale,
    '/status',
    network ? (ja ? '測定ネットワーク' : 'Measurement network') : ja ? 'サービス稼働状況' : 'Service status',
    ja
      ? 'net.aki.sh の稼働状況、Web の応答履歴、測定拠点の通信品質を確認できます。'
      : 'Check net.aki.sh service status, website availability history and regional connectivity.',
  );
}
export default async function Page({ params, searchParams }: Props) {
  const { site, view } = await searchParams;
  if (site !== undefined) return <PublicStatus site={typeof site === 'string' ? site : ''} />;
  const locale = await pageLocale(params),
    ja = locale === 'ja',
    network = view === 'network';
  const history = view === 'history';
  const title = ja ? '稼働状況' : 'Service status';
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <h1 className="page-title">{title}</h1>
      <nav className="page-tabs" aria-label={title}>
        {['', '?view=history', '?view=network'].map((path, i) => (
          <Link
            key={path}
            href={'/' + locale + '/status' + path}
            aria-current={i === (network ? 2 : history ? 1 : 0) ? 'page' : undefined}
            className="inline-flex items-center justify-center hover:no-underline"
          >
            {(ja ? ['現在', '稼働履歴', '通信品質'] : ['Overview', 'History', 'Network'])[i]}
          </Link>
        ))}
      </nav>
      {network ? <Observatory /> : <PlatformHealth key={history ? 'history' : 'overview'} history={history} />}
    </div>
  );
}
