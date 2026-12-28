import { distanceKm } from './distance.ts';
import type { Spot } from './placeHints.ts';

// Which place to show for an address, and how sure that is.
//
// Measured in December 2026 on 3,456 addresses whose place is known (RIPE Atlas
// probes and anchors): where GeoLite2 gives a small radius the city is mostly
// right, and where it does not, or where the databases contradict each other,
// often it is not. Many addresses are simply used all over a country (transix,
// v6plus, Free in France), and no database can place those. The radius given here
// is the one that held 8 of 10 of the test addresses in the same situation.

/** What one database says. `radius` is the database's own estimate (GeoLite2 only). */
export type Candidate = Omit<Spot, 'radius' | 'country'> & { country: string | null; radius: number | null; timeZone: string | null };
export type Chosen = Omit<Spot, 'country'> & { country: string | null; timeZone: string | null; /** Good enough to name the place, not just the country. */ sure: boolean; /** The other database's country, when the two contradict each other: either is wrong in a third to half of the cases. */ otherCountry: string | null };

/** Up to this many km off, naming the city is still fair. */
const CITY_KM = 60;
const COUNTRY_KM = 1000;

const fold = (name: string | null) => name?.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^the | prefecture$/g, '') ?? null;

function radiusOf(place: Candidate, other: Candidate | null): number {
  if (!place.city) return COUNTRY_KM;
  const apart = other ? distanceKm(place, other) : Infinity;
  const own = place.radius;
  if (own === null) return apart > 500 ? COUNTRY_KM : 320; // only DB-IP names a city
  const agree = apart < 50;
  if (own <= 5) return 20;
  if (own <= 10) return agree ? 20 : 50;
  if (own <= 20) return agree ? 20 : 100;
  if (own <= 50) return agree ? 55 : 130;
  if (own <= 100) return agree ? 150 : 200;
  if (own <= 200) return agree ? 270 : 340;
  return COUNTRY_KM;
}

const inside = (place: Candidate, spot: Spot) => (spot.region !== null && fold(place.region) === fold(spot.region)) || distanceKm(place, spot) <= (spot.region === null ? spot.radius : spot.radius / 2);

/**
 * `hint` is what the reverse name or the cloud's own list says. It is coarse but
 * right, so a database is only believed where it does not contradict it.
 */
export function choosePlace(geolite: Candidate | null, dbip: Candidate | null, hint: Spot | null = null): Chosen | null {
  const candidates = [geolite, dbip].filter((c): c is Candidate => c !== null);
  if (hint) {
    const fitting = candidates.find((c) => c.city && inside(c, hint));
    if (!fitting) return { ...hint, timeZone: hint.country === 'JP' ? 'Asia/Tokyo' : null, sure: true, otherCountry: null };
    const radius = Math.min(hint.radius, radiusOf(fitting, candidates.find((c) => c !== fitting) ?? null));
    return { ...fitting, radius, sure: true, otherCountry: null };
  }
  const place = candidates.find((c) => c.city) ?? candidates[0];
  if (!place) return null;
  const other = candidates.find((c) => c !== place) ?? null;
  const otherCountry = other?.country && place.country && other.country !== place.country ? other.country : null;
  const radius = otherCountry ? COUNTRY_KM : radiusOf(place, other);
  return { ...place, radius, sure: radius <= CITY_KM, otherCountry };
}
