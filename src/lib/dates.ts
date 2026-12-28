import type { Locale } from '../i18n/locales.ts';

export function date(value: string | undefined | null, locale: Locale) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(parsed);
}

/** "48 分" / "48 min": how long a DNS answer may be reused. */
export function ttlText(seconds: number, locale: Locale) {
  const [value, unit] = seconds < 60 ? [seconds, 'second'] : seconds < 3600 ? [Math.round(seconds / 60), 'minute'] : seconds < 86_400 ? [Math.round(seconds / 3600), 'hour'] : [Math.round(seconds / 86_400), 'day'];
  return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short' }).format(value);
}

/** Whole days from now until a date (negative when it has passed). */
export const daysUntil = (value: string) => Math.floor((new Date(value).getTime() - Date.now()) / 86_400_000);
