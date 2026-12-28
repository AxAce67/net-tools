import { en } from './en';
import { ja, type Dictionary } from './ja';
import type { Locale } from './locales';

// Server only: pages pass each component its slice as props, so the browser
// gets one language. Components import the type from here and helpers from text.ts.
export type { Dictionary };

const DICTIONARIES: Record<Locale, Dictionary> = { ja, en };

export function getDictionary(locale: Locale): Dictionary {
  return DICTIONARIES[locale];
}
