// Cloudflare answers /cdn-cgi/trace on every proxied site with what it saw of
// this very connection (HTTP and TLS version, key exchange, encrypted SNI,
// which data centre, WARP). It never reaches our server.

import type { Locale } from '@/i18n/locales';
import { withNote } from '@/i18n/text';

export type Trace = Record<string, string>;

export async function fetchTrace(): Promise<Trace | null> {
  try {
    const response = await fetch('/cdn-cgi/trace', { cache: 'no-store', signal: AbortSignal.timeout(5_000) });
    if (!response.ok) return null;
    const trace: Trace = {};
    for (const line of (await response.text()).split('\n')) {
      const at = line.indexOf('=');
      if (at > 0) trace[line.slice(0, at)] = line.slice(at + 1).trim();
    }
    return trace.colo ? trace : null;
  } catch {
    return null;
  }
}

export const usesWarp = (trace: Trace) => trace.warp === 'on' || trace.warp === 'plus';

// Cloudflare data centres are named by the nearest airport code.
const COLOS: Record<string, [string, string]> = {
  NRT: ['東京', 'Tokyo'], HND: ['東京', 'Tokyo'], KIX: ['大阪', 'Osaka'], ITM: ['大阪', 'Osaka'], FUK: ['福岡', 'Fukuoka'], OKA: ['那覇', 'Naha'],
  CTS: ['札幌', 'Sapporo'], NGO: ['名古屋', 'Nagoya'], ICN: ['ソウル', 'Seoul'], TPE: ['台北', 'Taipei'], HKG: ['香港', 'Hong Kong'], SIN: ['シンガポール', 'Singapore'],
  BKK: ['バンコク', 'Bangkok'], MNL: ['マニラ', 'Manila'], SYD: ['シドニー', 'Sydney'], MEL: ['メルボルン', 'Melbourne'], BOM: ['ムンバイ', 'Mumbai'], DEL: ['デリー', 'Delhi'],
  LAX: ['ロサンゼルス', 'Los Angeles'], SJC: ['サンノゼ', 'San Jose'], SEA: ['シアトル', 'Seattle'], PHX: ['フェニックス', 'Phoenix'], DFW: ['ダラス', 'Dallas'], ORD: ['シカゴ', 'Chicago'],
  IAD: ['ワシントン', 'Washington'], EWR: ['ニューアーク', 'Newark'], ATL: ['アトランタ', 'Atlanta'], MIA: ['マイアミ', 'Miami'], YYZ: ['トロント', 'Toronto'],
  LHR: ['ロンドン', 'London'], AMS: ['アムステルダム', 'Amsterdam'], FRA: ['フランクフルト', 'Frankfurt'], CDG: ['パリ', 'Paris'], MAD: ['マドリード', 'Madrid'], ARN: ['ストックホルム', 'Stockholm'],
  GRU: ['サンパウロ', 'São Paulo'], JNB: ['ヨハネスブルグ', 'Johannesburg'], DXB: ['ドバイ', 'Dubai'],
};

export function coloName(code: string, locale: Locale): string {
  const name = COLOS[code]?.[locale === 'ja' ? 0 : 1];
  return name ? withNote(locale, name, code) : code;
}
