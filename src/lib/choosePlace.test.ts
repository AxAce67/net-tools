import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sameTimeZone } from './timeZones.ts';
import { choosePlace, type Candidate } from './choosePlace.ts';
import { guessedPlace, placeName } from './place.ts';
import { placeFromName, placeFromNames, placeOfRegion } from './placeHints.ts';

const at = (city: string | null, region: string | null, lat: number, lon: number, radius: number | null = null): Candidate => ({ city, cityJa: null, region, regionJa: null, country: 'JP', lat, lon, radius, timeZone: 'Asia/Tokyo' });
const YOKOHAMA = at('Yokohama', 'Kanagawa', 35.44, 139.64, 10);
const WORDS = { guess: '{place} {km}', guessCountry: 'or {country}' };
const OSAKA = at('Osaka', 'Osaka', 34.69, 135.5);

test('prefectures in the reverse names of Japanese providers', () => {
  const of = (name: string) => placeFromName(name)?.region ?? null;
  assert.equal(of('FL1-119-241-77-92.hkd.mesh.ad.jp'), 'Hokkaido');
  assert.equal(of('p4995054-ipxg00q01osakachuo.osaka.ocn.ne.jp'), 'Osaka');
  assert.equal(of('fs276edbb4.knge123.ap.nuro.jp'), 'Kanagawa');
  assert.equal(of('p0345d0.sitmnt01.ap.so-net.ne.jp'), 'Saitama');
  assert.equal(of('i60-46-134-52.s41.a028.ap.plala.or.jp'), 'Hyogo');
  assert.equal(placeFromName('ik1-324-22277.vs.sakura.ne.jp')?.city, 'Ishikari');
  assert.equal(placeFromName('nrt12s23-in-x0e.1e100.net')?.city, 'Tokyo');
});

test('names that do not stand for one prefecture say nothing', () => {
  for (const name of ['p794130-ipoe.ipoe.ocn.ne.jp', 'flh2-125-198-225-161.osk.mesh.ad.jp', 'p1.tubecm01.ap.so-net.ne.jp', 'i1.s99.a049.ap.plala.or.jp', 'x.osaka.ocn.ne.jp.example.com', '', null]) assert.equal(placeFromName(name), null, String(name));
});

test('names of one address that contradict each other say nothing', () => {
  assert.equal(placeFromNames(['syd10s01-in-f99.1e100.net', 'nrt12s30-in-f3.1e100.net']), null);
  assert.equal(placeFromNames(['nrt12s30-in-f3.1e100.net', 'example.com'])?.city, 'Tokyo');
  assert.equal(placeFromNames([]), null);
});

test('a hint corrects a database in the wrong prefecture and keeps one in the right', () => {
  const osaka = placeFromName('p1-ipxg1.osaka.ocn.ne.jp');
  assert.equal(choosePlace(YOKOHAMA, null, osaka)?.region, 'Osaka');
  assert.equal(choosePlace(YOKOHAMA, OSAKA, osaka)?.city, 'Osaka');
  assert.equal(choosePlace(YOKOHAMA, OSAKA, osaka)?.sure, true);
  assert.equal(choosePlace(YOKOHAMA, null, placeOfRegion('aws', 'ap-northeast-3'))?.city, 'Osaka');
  assert.equal(placeOfRegion('aws', 'GLOBAL'), null);
});

test('the city is only sure when the database is, or both agree', () => {
  assert.equal(choosePlace(YOKOHAMA, OSAKA)?.sure, true);
  assert.equal(choosePlace({ ...YOKOHAMA, radius: 200 }, OSAKA)?.sure, false);
  assert.equal(choosePlace(at(null, null, 35.69, 139.69, 500), OSAKA)?.sure, false);
  assert.equal(choosePlace(null, null), null);
});

test('an unsure city is not named as the answer', () => {
  const japan = { code: 'JP', name: { ja: '日本', en: 'Japan' } };
  const sure = { ...choosePlace(YOKOHAMA, null)!, otherCountry: null };
  const unsure = { ...choosePlace({ ...YOKOHAMA, radius: 200 }, OSAKA)!, otherCountry: null };
  assert.equal(placeName(sure, japan, 'en'), 'Yokohama, Kanagawa (Japan)');
  assert.equal(guessedPlace(sure, 'en', WORDS), null);
  assert.equal(placeName(unsure, japan, 'ja'), '日本');
  assert.equal(guessedPlace(unsure, 'en', WORDS), 'Yokohama, Kanagawa 340');
});

test('databases that name different countries make even the country a guess', () => {
  const paris: Candidate = { ...at('Paris', null, 48.86, 2.35), country: 'FR' };
  const chosen = choosePlace(YOKOHAMA, paris)!;
  assert.equal(chosen.sure, false);
  assert.equal(chosen.otherCountry, 'FR');
  assert.equal(guessedPlace({ ...chosen, otherCountry: { code: 'FR', name: { ja: 'フランス', en: 'France' } } }, 'ja', WORDS), 'or フランス');
  assert.equal(choosePlace(YOKOHAMA, paris, placeFromName('p1-ipxg1.osaka.ocn.ne.jp'))?.otherCountry, null);
});

test('time zones: an unsure city is compared with its whole country', () => {
  assert.equal(sameTimeZone('Asia/Tokyo', { timeZone: 'Asia/Seoul', sure: true, otherCountry: null }, 'KR'), true);
  assert.equal(sameTimeZone('America/Los_Angeles', { timeZone: 'America/New_York', sure: true, otherCountry: null }, 'US'), false);
  assert.equal(sameTimeZone('America/Los_Angeles', { timeZone: 'America/New_York', sure: false, otherCountry: null }, 'US'), true);
  assert.equal(sameTimeZone('Asia/Tokyo', { timeZone: 'America/New_York', sure: false, otherCountry: null }, 'US'), false);
  assert.equal(sameTimeZone('Asia/Tokyo', { timeZone: 'America/New_York', sure: false, otherCountry: { code: 'FR', name: {} } }, 'US'), null);
});
