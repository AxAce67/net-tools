// What an address says about its own place, apart from the databases: many
// Japanese providers put the prefecture into the reverse name, and the large
// clouds publish which region each of their blocks belongs to.
//
// The codes were checked in December 2026 against about 5,800 reverse names of
// Japanese addresses. Codes that did not stand for one prefecture (So-net's
// "tubecm", eonet's and commufa's areas) are left out on purpose.

export type Spot = { city: string | null; cityJa: string | null; region: string | null; regionJa: string | null; country: string; lat: number; lon: number; /** km around the point that the place covers */ radius: number };

// JIS order (Plala numbers its areas a001–a047 like this): name, Japanese name,
// its capital's position, km that cover it, BIGLOBE's and NURO's codes, So-net's.
const PREFECTURES: [string, string, number, number, number, string, string?][] = [
  ['Hokkaido', '北海道', 43.06, 141.35, 200, 'hkd', 'hkid'], ['Aomori', '青森県', 40.82, 140.74, 80, 'aom'], ['Iwate', '岩手県', 39.7, 141.15, 90, 'iwa', 'iwat'],
  ['Miyagi', '宮城県', 38.27, 140.87, 70, 'myg', 'miyg'], ['Akita', '秋田県', 39.72, 140.1, 80, 'aki'], ['Yamagata', '山形県', 38.24, 140.36, 80, 'ygt'],
  ['Fukushima', '福島県', 37.75, 140.47, 90, 'fks'], ['Ibaraki', '茨城県', 36.34, 140.45, 70, 'iba ibr', 'ibrk'], ['Tochigi', '栃木県', 36.57, 139.88, 50, 'tcg', 'tocg'],
  ['Gunma', '群馬県', 36.39, 139.06, 60, 'gnm'], ['Saitama', '埼玉県', 35.86, 139.65, 50, 'stm', 'sitm'], ['Chiba', '千葉県', 35.6, 140.12, 60, 'chb', 'chib'],
  ['Tokyo', '東京都', 35.69, 139.69, 40, 'tky', 'toky'], ['Kanagawa', '神奈川県', 35.45, 139.64, 50, 'kng', 'kngw'], ['Niigata', '新潟県', 37.9, 139.02, 120, 'nig', 'nigt'],
  ['Toyama', '富山県', 36.7, 137.21, 50, 'tym'], ['Ishikawa', '石川県', 36.59, 136.63, 90, 'isk'], ['Fukui', '福井県', 36.07, 136.22, 70, 'fki'],
  ['Yamanashi', '山梨県', 35.66, 138.57, 50, 'ymn'], ['Nagano', '長野県', 36.65, 138.18, 130, 'ngn', 'ngno'], ['Gifu', '岐阜県', 35.39, 136.72, 90, 'gif'],
  ['Shizuoka', '静岡県', 34.98, 138.38, 90, 'szo', 'szok'], ['Aichi', '愛知県', 35.18, 136.91, 70, 'aic', 'aici'], ['Mie', '三重県', 34.73, 136.51, 110, 'mie'],
  ['Shiga', '滋賀県', 35.0, 135.87, 60, 'sig'], ['Kyoto', '京都府', 35.02, 135.76, 90, 'kyt', 'kyot'], ['Osaka', '大阪府', 34.69, 135.5, 50, 'osk', 'osak'],
  ['Hyogo', '兵庫県', 34.69, 135.18, 90, 'hyg', 'hyog'], ['Nara', '奈良県', 34.69, 135.83, 70, 'nra', 'nara'], ['Wakayama', '和歌山県', 34.23, 135.17, 100, 'wky'],
  ['Tottori', '鳥取県', 35.5, 134.24, 90, 'ttr'], ['Shimane', '島根県', 35.47, 133.05, 140, 'smn'], ['Okayama', '岡山県', 34.66, 133.93, 70, 'oky', 'okym'],
  ['Hiroshima', '広島県', 34.4, 132.46, 90, 'hrs'], ['Yamaguchi', '山口県', 34.19, 131.47, 70, 'ygc', 'ymgc'], ['Tokushima', '徳島県', 34.07, 134.56, 70, 'tks'],
  ['Kagawa', '香川県', 34.34, 134.04, 50, 'kgw'], ['Ehime', '愛媛県', 33.84, 132.77, 90, 'ehm', 'ehim'], ['Kochi', '高知県', 33.56, 133.53, 110, 'koc'],
  ['Fukuoka', '福岡県', 33.61, 130.42, 70, 'fko', 'fkok'], ['Saga', '佐賀県', 33.25, 130.3, 50, 'sag'], ['Nagasaki', '長崎県', 32.74, 129.87, 120, 'ngs'],
  ['Kumamoto', '熊本県', 32.79, 130.74, 80, 'kmm', 'kmmt'], ['Oita', '大分県', 33.24, 131.61, 80, 'oit', 'oita'], ['Miyazaki', '宮崎県', 31.91, 131.42, 100, 'myz', 'myzk'],
  ['Kagoshima', '鹿児島県', 31.56, 130.56, 100, 'kgs', 'kgsm'], ['Okinawa', '沖縄県', 26.21, 127.68, 70, 'okn'],
];

type Prefecture = (typeof PREFECTURES)[number];
const byName = new Map(PREFECTURES.map((p) => [p[0].toLowerCase(), p]));
const byCode = new Map(PREFECTURES.flatMap((p) => p[5].split(' ').map((code): [string, Prefecture] => [code, p])));
const bySoNet = new Map(PREFECTURES.flatMap((p): [string, Prefecture][] => (p[6] ? [[p[6], p]] : [])));

const RULES: [RegExp, (code: string) => Prefecture | undefined][] = [
  // fl1-119-241-77-92.hkd.mesh.ad.jp (BIGLOBE; its other kinds of line, such as flh, are used outside their prefecture)
  [/^fl\d+-[\d-]+\.([a-z]{3})\.mesh\.ad\.jp$/, (code) => byCode.get(code)],
  // p4995054-ipxg00q01osakachuo.osaka.ocn.ne.jp
  [/\.([a-z]+)\.ocn\.ne\.jp$/, (code) => byName.get(code)],
  // fs276edbb4.tkyc511.ap.nuro.jp: prefecture, a letter for the region, a number
  [/\.([a-z]{3})[a-z]\d+\.ap\.nuro\.jp$/, (code) => byCode.get(code)],
  // p0345d0.kngwnt01.ap.so-net.ne.jp
  [/\.([a-z]{4})(?:nt|ff)\d+\.ap\.so-net\.ne\.jp$/, (code) => bySoNet.get(code)],
  // i60-46-134-52.s41.a028.ap.plala.or.jp
  [/\.a0(\d\d)\.ap\.plala\.or\.jp$/, (code) => PREFECTURES[Number(code) - 1]],
];

/** Sakura's data centres: ik1-324-22277.vs.sakura.ne.jp stands in Ishikari. */
const SAKURA: Record<string, [string, string, string, number, number]> = {
  ik: ['Ishikari', '石狩市', 'hokkaido', 43.2, 141.3],
  tk: ['Tokyo', '東京', 'tokyo', 35.69, 139.69],
  os: ['Osaka', '大阪市', 'osaka', 34.69, 135.5],
};

/** An address can have several names (one of Google's says both Sydney and Tokyo): they only count when they agree. */
export function placeFromNames(names: string[]): Spot | null {
  const spots = names.flatMap((name) => placeFromName(name) ?? []);
  return spots.every((spot) => spot.lat === spots[0].lat && spot.lon === spots[0].lon) ? (spots[0] ?? null) : null;
}

export function placeFromName(hostname: string | null | undefined): Spot | null {
  const name = hostname?.toLowerCase().replace(/\.$/, '');
  if (!name) return null;
  const sakura = SAKURA[name.match(/^(ik|tk|os)\d+-\d+-\d+\.vs\.sakura\.ne\.jp$/)?.[1] ?? ''];
  if (sakura) {
    const [city, cityJa, prefecture, lat, lon] = sakura;
    const [region, regionJa] = byName.get(prefecture)!;
    return { city, cityJa, region, regionJa, country: 'JP', lat, lon, radius: 20 };
  }
  const google = GOOGLE[name.match(/^([a-z]{3})\d+s\d+-in-[a-z\d-]+\.1e100\.net$/)?.[1] ?? ''];
  if (google) return spotOf(google);
  for (const [pattern, find] of RULES) {
    const code = name.match(pattern)?.[1];
    const found = code && find(code);
    if (found) return { city: null, cityJa: null, region: found[0], regionJa: found[1], country: 'JP', lat: found[2], lon: found[3], radius: found[4] };
  }
  return null;
}

// Cities where the clouds have their regions. A region is several buildings, up
// to some tens of km apart, so this only corrects places that are far off.
const CITIES: Record<string, [string, string, string, number, number]> = {
  ashburn: ['Ashburn', 'アッシュバーン', 'US', 39.04, -77.49], columbus: ['Columbus', 'コロンバス', 'US', 39.96, -83.0], sanjose: ['San Jose', 'サンノゼ', 'US', 37.34, -121.89],
  boardman: ['Boardman', 'ボードマン', 'US', 45.84, -119.7], dalles: ['The Dalles', 'ザ・ダレス', 'US', 45.6, -121.18], councilbluffs: ['Council Bluffs', 'カウンシルブラフス', 'US', 41.26, -95.86],
  charleston: ['Moncks Corner', 'モンクスコーナー', 'US', 33.2, -80.01], dallas: ['Dallas', 'ダラス', 'US', 32.78, -96.8], losangeles: ['Los Angeles', 'ロサンゼルス', 'US', 34.05, -118.24],
  saltlake: ['Salt Lake City', 'ソルトレイクシティ', 'US', 40.76, -111.89], lasvegas: ['Las Vegas', 'ラスベガス', 'US', 36.17, -115.14], phoenix: ['Phoenix', 'フェニックス', 'US', 33.45, -112.07], chicago: ['Chicago', 'シカゴ', 'US', 41.88, -87.63],
  montreal: ['Montreal', 'モントリオール', 'CA', 45.5, -73.57], toronto: ['Toronto', 'トロント', 'CA', 43.65, -79.38], calgary: ['Calgary', 'カルガリー', 'CA', 51.05, -114.07],
  queretaro: ['Querétaro', 'ケレタロ', 'MX', 20.59, -100.39], monterrey: ['Monterrey', 'モンテレイ', 'MX', 25.69, -100.32], saopaulo: ['São Paulo', 'サンパウロ', 'BR', -23.55, -46.63], vinhedo: ['Vinhedo', 'ヴィニェード', 'BR', -23.03, -46.98], santiago: ['Santiago', 'サンティアゴ', 'CL', -33.45, -70.67], bogota: ['Bogotá', 'ボゴタ', 'CO', 4.71, -74.07],
  tokyo: ['Tokyo', '東京', 'JP', 35.69, 139.69], osaka: ['Osaka', '大阪市', 'JP', 34.69, 135.5], seoul: ['Seoul', 'ソウル', 'KR', 37.57, 126.98], chuncheon: ['Chuncheon', '春川', 'KR', 37.88, 127.73], taipei: ['Taipei', '台北', 'TW', 25.03, 121.57], changhua: ['Changhua', '彰化', 'TW', 24.05, 120.52], hongkong: ['Hong Kong', '香港', 'HK', 22.32, 114.17],
  singapore: ['Singapore', 'シンガポール', 'SG', 1.29, 103.85], jakarta: ['Jakarta', 'ジャカルタ', 'ID', -6.2, 106.85], batam: ['Batam', 'バタム', 'ID', 1.13, 104.05], kualalumpur: ['Kuala Lumpur', 'クアラルンプール', 'MY', 3.14, 101.69], bangkok: ['Bangkok', 'バンコク', 'TH', 13.76, 100.5],
  mumbai: ['Mumbai', 'ムンバイ', 'IN', 19.08, 72.88], hyderabad: ['Hyderabad', 'ハイデラバード', 'IN', 17.39, 78.49], delhi: ['Delhi', 'デリー', 'IN', 28.61, 77.21], sydney: ['Sydney', 'シドニー', 'AU', -33.87, 151.21], melbourne: ['Melbourne', 'メルボルン', 'AU', -37.81, 144.96], auckland: ['Auckland', 'オークランド', 'NZ', -36.85, 174.76],
  frankfurt: ['Frankfurt am Main', 'フランクフルト', 'DE', 50.11, 8.68], berlin: ['Berlin', 'ベルリン', 'DE', 52.52, 13.41], zurich: ['Zurich', 'チューリッヒ', 'CH', 47.37, 8.54], dublin: ['Dublin', 'ダブリン', 'IE', 53.35, -6.26], london: ['London', 'ロンドン', 'GB', 51.51, -0.13], cardiff: ['Newport', 'ニューポート', 'GB', 51.58, -3.0], paris: ['Paris', 'パリ', 'FR', 48.86, 2.35], marseille: ['Marseille', 'マルセイユ', 'FR', 43.3, 5.37], amsterdam: ['Amsterdam', 'アムステルダム', 'NL', 52.37, 4.9], eemshaven: ['Eemshaven', 'エームスハーヴェン', 'NL', 53.44, 6.83], stghislain: ['Saint-Ghislain', 'サン＝ギスラン', 'BE', 50.47, 3.87],
  stockholm: ['Stockholm', 'ストックホルム', 'SE', 59.33, 18.07], hamina: ['Hamina', 'ハミナ', 'FI', 60.57, 27.19], warsaw: ['Warsaw', 'ワルシャワ', 'PL', 52.23, 21.01], milan: ['Milan', 'ミラノ', 'IT', 45.46, 9.19], turin: ['Turin', 'トリノ', 'IT', 45.07, 7.69], madrid: ['Madrid', 'マドリード', 'ES', 40.42, -3.7], zaragoza: ['Zaragoza', 'サラゴサ', 'ES', 41.65, -0.88], jovanovac: ['Kragujevac', 'クラグイェヴァツ', 'RS', 44.01, 20.92],
  telaviv: ['Tel Aviv', 'テルアビブ', 'IL', 32.07, 34.78], jerusalem: ['Jerusalem', 'エルサレム', 'IL', 31.77, 35.21], bahrain: ['Manama', 'マナーマ', 'BH', 26.22, 50.58], dubai: ['Dubai', 'ドバイ', 'AE', 25.2, 55.27], abudhabi: ['Abu Dhabi', 'アブダビ', 'AE', 24.45, 54.38], doha: ['Doha', 'ドーハ', 'QA', 25.29, 51.53], dammam: ['Dammam', 'ダンマーム', 'SA', 26.42, 50.09], jeddah: ['Jeddah', 'ジッダ', 'SA', 21.49, 39.19], riyadh: ['Riyadh', 'リヤド', 'SA', 24.71, 46.68], capetown: ['Cape Town', 'ケープタウン', 'ZA', -33.92, 18.42], johannesburg: ['Johannesburg', 'ヨハネスブルグ', 'ZA', -26.2, 28.05],
};

// Regions that are missing here (new ones, or spread over a whole country) leave the databases' answer as it is.
const REGIONS: Record<'aws' | 'gcp' | 'oci', Record<string, string>> = {
  aws: { 'us-east-1': 'ashburn', 'us-east-2': 'columbus', 'us-west-1': 'sanjose', 'us-west-2': 'boardman', 'ca-central-1': 'montreal', 'ca-west-1': 'calgary', 'mx-central-1': 'queretaro', 'sa-east-1': 'saopaulo', 'ap-northeast-1': 'tokyo', 'ap-northeast-2': 'seoul', 'ap-northeast-3': 'osaka', 'ap-southeast-1': 'singapore', 'ap-southeast-2': 'sydney', 'ap-southeast-3': 'jakarta', 'ap-southeast-4': 'melbourne', 'ap-southeast-5': 'kualalumpur', 'ap-southeast-6': 'auckland', 'ap-southeast-7': 'bangkok', 'ap-south-1': 'mumbai', 'ap-south-2': 'hyderabad', 'ap-east-1': 'hongkong', 'ap-east-2': 'taipei', 'eu-central-1': 'frankfurt', 'eu-central-2': 'zurich', 'eu-west-1': 'dublin', 'eu-west-2': 'london', 'eu-west-3': 'paris', 'eu-north-1': 'stockholm', 'eu-south-1': 'milan', 'eu-south-2': 'zaragoza', 'il-central-1': 'telaviv', 'me-south-1': 'bahrain', 'af-south-1': 'capetown' },
  gcp: { 'us-central1': 'councilbluffs', 'us-east1': 'charleston', 'us-east4': 'ashburn', 'us-east5': 'columbus', 'us-south1': 'dallas', 'us-west1': 'dalles', 'us-west2': 'losangeles', 'us-west3': 'saltlake', 'us-west4': 'lasvegas', 'northamerica-northeast1': 'montreal', 'northamerica-northeast2': 'toronto', 'northamerica-south1': 'queretaro', 'southamerica-east1': 'saopaulo', 'southamerica-west1': 'santiago', 'asia-east1': 'changhua', 'asia-east2': 'hongkong', 'asia-northeast1': 'tokyo', 'asia-northeast2': 'osaka', 'asia-northeast3': 'seoul', 'asia-south1': 'mumbai', 'asia-south2': 'delhi', 'asia-southeast1': 'singapore', 'asia-southeast2': 'jakarta', 'australia-southeast1': 'sydney', 'australia-southeast2': 'melbourne', 'europe-central2': 'warsaw', 'europe-north1': 'hamina', 'europe-north2': 'stockholm', 'europe-southwest1': 'madrid', 'europe-west1': 'stghislain', 'europe-west2': 'london', 'europe-west3': 'frankfurt', 'europe-west4': 'eemshaven', 'europe-west6': 'zurich', 'europe-west8': 'milan', 'europe-west9': 'paris', 'europe-west10': 'berlin', 'europe-west12': 'turin', 'me-central1': 'doha', 'me-central2': 'dammam', 'me-west1': 'telaviv', 'africa-south1': 'johannesburg' },
  oci: { 'us-ashburn-1': 'ashburn', 'us-phoenix-1': 'phoenix', 'us-sanjose-1': 'sanjose', 'us-chicago-1': 'chicago', 'ca-montreal-1': 'montreal', 'ca-toronto-1': 'toronto', 'mx-queretaro-1': 'queretaro', 'mx-monterrey-1': 'monterrey', 'sa-saopaulo-1': 'saopaulo', 'sa-vinhedo-1': 'vinhedo', 'sa-santiago-1': 'santiago', 'sa-bogota-1': 'bogota', 'ap-tokyo-1': 'tokyo', 'ap-osaka-1': 'osaka', 'ap-seoul-1': 'seoul', 'ap-chuncheon-1': 'chuncheon', 'ap-singapore-1': 'singapore', 'ap-singapore-2': 'singapore', 'ap-batam-1': 'batam', 'ap-mumbai-1': 'mumbai', 'ap-hyderabad-1': 'hyderabad', 'ap-delhi-1': 'delhi', 'ap-sydney-1': 'sydney', 'ap-melbourne-1': 'melbourne', 'eu-frankfurt-1': 'frankfurt', 'eu-zurich-1': 'zurich', 'eu-amsterdam-1': 'amsterdam', 'eu-paris-1': 'paris', 'eu-marseille-1': 'marseille', 'eu-milan-1': 'milan', 'eu-turin-1': 'turin', 'eu-madrid-1': 'madrid', 'eu-madrid-3': 'madrid', 'eu-stockholm-1': 'stockholm', 'eu-jovanovac-1': 'jovanovac', 'uk-london-1': 'london', 'uk-cardiff-1': 'cardiff', 'il-jerusalem-1': 'jerusalem', 'me-dubai-1': 'dubai', 'me-abudhabi-1': 'abudhabi', 'me-jeddah-1': 'jeddah', 'me-riyadh-1': 'riyadh', 'af-johannesburg-1': 'johannesburg' },
};

/** Google's servers carry the code of the nearest airport: nrt12s23-in-x0e.1e100.net. */
const GOOGLE: Record<string, string> = { nrt: 'tokyo', hnd: 'tokyo', kix: 'osaka', icn: 'seoul', tpe: 'taipei', tsa: 'taipei', hkg: 'hongkong', sin: 'singapore', bom: 'mumbai', del: 'delhi', syd: 'sydney', mel: 'melbourne', fra: 'frankfurt', lhr: 'london', par: 'paris', ams: 'amsterdam', zrh: 'zurich', mil: 'milan', mad: 'madrid', arn: 'stockholm', waw: 'warsaw', iad: 'ashburn', dfw: 'dallas', lax: 'losangeles', ord: 'chicago', yyz: 'toronto', gru: 'saopaulo', scl: 'santiago' };

export type Cloud = keyof typeof REGIONS;

export function placeOfRegion(cloud: Cloud, region: string): Spot | null {
  return spotOf(REGIONS[cloud][region]);
}

function spotOf(id: string): Spot | null {
  const found = CITIES[id];
  if (!found) return null;
  const [city, cityJa, country, lat, lon] = found;
  return { city, cityJa, region: null, regionJa: null, country, lat, lon, radius: 100 };
}
