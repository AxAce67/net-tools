import NotFoundView from '@/components/NotFoundView';
import { getDictionary } from '@/i18n/dictionaries';

// This page is not told its language, so the view picks from both.
export default function NotFound() {
  const [ja, en] = [getDictionary('ja'), getDictionary('en')];
  return <NotFoundView texts={{ ja: { ...ja.notFound, links: ja.nav }, en: { ...en.notFound, links: en.nav } }} />;
}
