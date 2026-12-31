import { EXTRA_TOOLS, TOOLS } from './tools.ts';
import { ME_TESTS } from '../me/tests.ts';

const ids = new Set<string>([...TOOLS, ...EXTRA_TOOLS, ...ME_TESTS]);

export function favorites(raw: string | null) {
  try {
    const list: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(list) ? [...new Set(list.filter((id): id is string => typeof id === 'string' && ids.has(id)))] : [];
  } catch {
    return [];
  }
}

const aliases: Record<string, string> = {
  cron: 'crontab スケジュール 実行予定 schedule',
  epoch: 'timestamp unixtime 時間変換 タイムスタンプ utc jst',
  v6split: 'ipv6 cidr 分割 prefix subnet',
  bdp: 'tcp window ウィンドウ rtt 帯域',
  ipformat: 'binary hex dec 進数 ip変換',
  aggregate: 'cidr 集約 統合 merge summarize',
  overlap: 'cidr 重複 包含 contains compare',
  range: 'ip range cidr 範囲',
  mac: 'oui メーカー ベンダー vendor',
  har: 'http network requests 通信記録',
  resolvers: 'dot doh google cloudflare quad9 nextdns',
  delegation: '委任 親ゾーン ネームサーバー ns',
  expiry: 'tls ssl 証明書 更新 期限切れ expiration renewal',
  http: 'waterfall ウォーターフォール 応答待ち',
  speed: 'bufferbloat バッファーブロート 負荷 速度 回線が遅い ネットが遅い wifi slow download upload speed test',
  quality: '回線安定性 モニター stability monitor 切断 不安定 途切れる ラグ packet loss jitter unstable',
  latency: '遅延 ping latency',
  clock: 'ntp 時刻 時計 時間のずれ time sync',
  ping: 'traceroute mtr 経路 遅延',
  ssl: 'tls 証明書 有効期限 https',
  certificate: 'pem der x509 証明書',
  subnet: 'cidr netmask サブネット',
  dnsleak: 'dns leak 漏洩',
  mail: 'spf dkim dmarc mx',
  site: 'つながらない 繋がらない site down offline',
  receive: 'メールが届かない missing email',
  junk: '迷惑メール spam',
  propagation: 'dns 反映 浸透',
  whois: '所有者 rdap',
  ipinfo: 'ip address ipアドレス 位置情報',
};

export const normalize = (value: string) => value.normalize('NFKC').toLowerCase().trim();

export function matches(query: string, value: string) {
  const haystack = normalize(value);
  return normalize(query)
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}

export function search<T extends { id: string; name: string; description: string }>(items: T[], input: string) {
  const query = normalize(input);
  if (!query) return [];
  return items
    .flatMap((item) => {
      const title = normalize(item.name);
      const keys = item.id + ' ' + title;
      const keywords = keys + ' ' + (aliases[item.id] ?? '');
      const rank =
        item.id === query || title === query
          ? 0
          : keys.includes(query)
            ? 1
            : matches(query, keywords)
              ? 2
              : matches(query, keywords + ' ' + item.description)
                ? 3
                : -1;
      return rank < 0 ? [] : [{ item, rank }];
    })
    .sort((a, b) => a.rank - b.rank)
    .map((hit) => hit.item);
}
