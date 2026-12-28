import { fill, withNote } from '../i18n/text.ts';
import type { Locale } from '../i18n/locales.ts';
import type { IpInfo } from './server/lookup.ts';

// Names of places and providers, as the pages show them.

type Location = IpInfo['location'] | undefined;

/** The city in the page's language when the database has it. */
export function cityName(location: Location, locale: Locale): string | null {
  return (locale === 'ja' ? location?.cityJa : null) ?? location?.city ?? null;
}

/** "日本" / "Japan" */
export function countryName(country: IpInfo['country'] | undefined, locale: Locale): string | null {
  return country ? (country.name[locale] ?? country.code) : null;
}

function localName(location: Location, locale: Locale): string {
  const region = (locale === 'ja' ? location?.regionJa : null) ?? location?.region;
  const city = cityName(location, locale);
  // 東京, 東京都 says the same twice.
  if (city && region?.startsWith(city)) return region;
  return [city, region].filter(Boolean).join(', ');
}

/** "横浜市, 神奈川県（日本）" / "Yokohama, Kanagawa (Japan)"; only the country when the city is a guess (see guessedPlace). */
export function placeName(location: Location, country: IpInfo['country'] | undefined, locale: Locale): string | null {
  const local = localName(location, locale);
  const nation = countryName(country, locale);
  return local && (location?.sure || !nation) ? withNote(locale, local, nation) : nation;
}

/** What to add for an address whose city, or even country, is often wrong. Null when the place is sure. */
export function guessedPlace(location: Location, locale: Locale, words: { guess: string; guessCountry: string }): string | null {
  if (location?.otherCountry) return fill(words.guessCountry, { country: countryName(location.otherCountry, locale)! });
  const place = localName(location, locale);
  return place && location && !location.sure ? fill(words.guess, { place, km: String(location.radius) }) : null;
}

/** "KDDI CORPORATION（AS2516）" / "KDDI CORPORATION (AS2516)" */
export function providerName(asn: IpInfo['asn'] | undefined, locale: Locale): string | null {
  return asn ? withNote(locale, asn.org, `AS${asn.number}`) : null;
}

/** "日本（Tokyo）" / "Japan (Tokyo)": where a measuring point is. Singapore and Hong Kong are country and city at once. */
export function probePlace({ country, city }: { country: string; city: string }, locale: Locale): string {
  const name = (language: string) => new Intl.DisplayNames([language], { type: 'region', style: 'short' }).of(country) ?? country;
  return withNote(locale, name(locale), name('en').startsWith(city) ? null : city);
}
