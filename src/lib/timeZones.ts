/** "+09:00" style offset of a time zone right now. */
function offset(timeZone: string): string | null {
  try {
    const part = new Intl.DateTimeFormat('en', { timeZone, timeZoneName: 'longOffset' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName');
    return part?.value.replace('GMT', '') || '+00:00';
  } catch {
    return null;
  }
}

/** All zones of a country, where the browser knows them. */
function zonesOf(country: string): string[] {
  try {
    const region = new Intl.Locale('und', { region: country }) as Intl.Locale & { getTimeZones?: () => string[]; timeZones?: string[] };
    return region.getTimeZones?.() ?? region.timeZones ?? [];
  } catch {
    return [];
  }
}

/**
 * Does the device's clock fit the place of its address? When only the country
 * is sure, any zone of that country fits. Null when that cannot be told.
 */
export function sameTimeZone(device: string, place: { timeZone: string | null; sure: boolean; otherCountry: unknown }, country: string | undefined): boolean | null {
  const here = offset(device);
  if (!here || !place.timeZone) return null;
  if (here === offset(place.timeZone)) return true;
  if (place.sure) return false;
  const zones = country && !place.otherCountry ? zonesOf(country) : [];
  return zones.length ? zones.some((zone) => offset(zone) === here) : null;
}
