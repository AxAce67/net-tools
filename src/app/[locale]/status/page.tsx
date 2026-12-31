import PlatformHealth from '@/components/PlatformHealth';
import PublicStatus from '@/components/PublicStatus';
export const metadata = { title: 'Service status · net.aki.sh', robots: { index: false, follow: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  const { site } = await searchParams;
  if(site===undefined)return <PlatformHealth/>;
  return <PublicStatus site={typeof site === 'string' ? site : ''} />;
}
