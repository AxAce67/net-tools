import type { Locale } from './locales.ts';

// Putting translated pieces together the way each language does.

/** Fill {name} placeholders. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}

/** "text（note）" / "text (note)"; just the text without a note. */
export function withNote(locale: Locale, text: string, note: string | null | undefined): string {
  if (!note) return text;
  return locale === 'ja' ? `${text}（${note}）` : `${text} (${note})`;
}

export const LIST_SEPARATOR: Record<Locale, string> = { ja: '、', en: ', ' };

/** "A、B" / "A, B" */
export function listText(locale: Locale, items: readonly string[]): string {
  return items.join(LIST_SEPARATOR[locale]);
}
