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
  const title = ja ? 'サービス稼働状況' : 'Service status';
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <nav className="page-tabs" aria-label={title}>
        {['', '?view=network'].map((path, i) => (
          <Link
            key={path}
            href={'/' + locale + '/status' + path}
            aria-current={network === !!i ? 'page' : undefined}
            className="inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-medium text-muted-foreground hover:bg-accent hover:no-underline aria-[current=page]:bg-secondary aria-[current=page]:text-secondary-foreground max-sm:flex-1"
          >
            {(ja ? ['稼働状況', '測定ネットワーク'] : ['Overview', 'Measurement network'])[i]}
          </Link>
        ))}
      </nav>
      {network ? <Observatory /> : <PlatformHealth />}
    </div>
  );
}
