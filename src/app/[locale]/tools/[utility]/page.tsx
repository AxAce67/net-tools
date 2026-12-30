import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { getDictionary } from '@/i18n/dictionaries';
import { pageLocale } from '@/i18n/pageLocale';
import { pageMetadata } from '@/i18n/metadata';
import { toolNames } from '@/i18n/toolNames';
import { isUtility, UTILITIES } from '@/components/lookup/tools';
import { ToolFrame } from '@/components/Frame';
import UtilityView from '@/components/UtilityView';

type Props = { params: Promise<{ locale: string; utility: string }> };
export function generateStaticParams() {
  return UTILITIES.map((utility) => ({ utility }));
}
async function info({ params }: Props) {
  const locale = await pageLocale(params);
  const { utility } = await params;
  if (!isUtility(utility)) notFound();
  const t = getDictionary(locale);
  return { locale, utility, t, ...t.utilities[utility] };
}
export async function generateMetadata(props: Props) {
  const { locale, utility, name, description } = await info(props);
  return pageMetadata(locale, '/tools/' + utility, name, description);
}
export default async function Page(props: Props) {
  const { locale, utility, t, name, description } = await info(props);
  return (
    <ToolFrame tool={utility} title={name} lead={description} t={t.lookup} names={toolNames(t)} locale={locale}>
      <Suspense>
        <UtilityView key={utility} tool={utility} />
      </Suspense>
    </ToolFrame>
  );
}
