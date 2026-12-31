import { redirect } from 'next/navigation';
import { pageLocale } from '@/i18n/pageLocale';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  redirect('/' + (await pageLocale(params)) + '/status?view=network');
}
