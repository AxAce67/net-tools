export const LOCALES = ['ja', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

export function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

/** Japanese when the browser lists it before English, otherwise English. */
export function pickLocale(acceptLanguage: string | null): Locale {
  const tags = (acceptLanguage ?? '').toLowerCase().split(',').map((part) => part.trim().split(';')[0]);
  const ja = tags.findIndex((tag) => tag.startsWith('ja'));
  const en = tags.findIndex((tag) => tag.startsWith('en'));
  if (ja >= 0 && (en < 0 || ja < en)) return 'ja';
  return 'en';
}
