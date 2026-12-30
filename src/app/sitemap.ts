import type { MetadataRoute } from 'next';
import { methods } from '@/lib/publicApi';
import { LOCALES } from '@/i18n/locales';
import { TOOLS, UTILITIES } from '@/components/lookup/tools';
import { GUIDE_IDS } from '@/components/lookup/guides';
import { ME_TESTS } from '@/components/me/tests';

const BASE = 'https://net.aki.sh';

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = [
    '',
    '/monitor',
    '/monitor/server',
    '/settings',
    '/developers',
    ...Object.keys(methods).map((k) => '/developers/' + k),
    '/lookup',
    '/subnet',
    '/transfer',
    '/dnssec',
    '/rpki',
    '/certificate',
    '/mailheader',
    '/dns',
    '/privacy',
    ...UTILITIES.map((id) => `/tools/${id}`),
    ...TOOLS.map((tool) => `/lookup/${tool}`),
    ...GUIDE_IDS.map((guide) => `/guide/${guide}`),
    ...ME_TESTS.map((test) => `/me/${test}`),
  ];
  return LOCALES.flatMap((locale) => paths.map((path) => ({ url: `${BASE}/${locale}${path}` })));
}
