// Short interpretations specific to the current view. Keep primary findings visible without opening help.
type Tip = [string, string, string];
const delay: Tip = [
  'RTT',
  '要求を送って応答が戻るまでの時間です。同じ測定先で比べてください。',
  'Time from sending a request to receiving a reply. Compare readings for the same destination.',
];
const jitter: Tip = [
  'Jitter',
  '連続した応答時間の差を絶対値で平均します。大きいと通話の音声が途切れやすくなります。',
  'Mean absolute change between successive delays. Large changes can disrupt calls.',
];
const loss: Tip = [
  'WebRTC',
  '損失率は Cloudflare の中継経由で測ります。拠点への HTTPS 通信とは経路が異なります。',
  'Loss uses a Cloudflare relay. This is a different path from HTTPS to the selected region.',
];
const ttl: Tip = [
  'TTL',
  'DNS の回答を再利用できる時間です。残り時間は問い合わせ先によって異なります。',
  'How long a DNS answer can be reused. Remaining time can vary across resolvers.',
];
const asn: Tip = [
  'ASN',
  'ネットワークを識別する番号です。運営組織とサイトの所有者は異なる場合があります。',
  'An identifier for a network. Its operator may differ from the site owner.',
];
const roa: Tip = [
  'ROA',
  'どの AS がどのアドレス範囲を広告できるかを示します。経路全体は検証しません。',
  'Specifies which AS can announce an address range. It does not verify the full path.',
];
const san: Tip = [
  'SAN',
  '証明書に記載された別名の一覧です。接続先の名前が含まれるか確認します。',
  'Alternative names in the certificate. Check whether they cover the host you use.',
];
const mx: Tip = [
  'MX',
  'メールを受け取るサーバーの指定です。優先度の数字が小さい順に試します。',
  'Mail receiving servers. Lower preference numbers are tried first.',
];
const auth: Tip = [
  'SPF / DKIM / DMARC',
  '送信元、署名、差出人ドメインとの整合性を確認します。公開設定と実際のメールの判定は別です。',
  'Check sending hosts, message signatures and alignment with the From domain. Published policy alone cannot confirm an individual message.',
];
const v6: Tip = [
  'AAAA',
  'ホスト名に対応する IPv6 アドレスです。登録されていても接続できるとは限りません。',
  'IPv6 addresses for a host. A published address alone does not prove connectivity.',
];
const webrtc: Tip = [
  'WebRTC',
  'ブラウザが接続に使えるアドレスを調べます。情報が制限されると比較できません。',
  'Checks addresses available to the browser. Privacy controls can leave too little information to compare.',
];
export const readingTips: Record<string, Tip[]> = {
  dnscompare: [['DNS','TTL と順序を除いて回答を比較します。','Ignores TTL and answer order.']],
  caa: [['CAA','issuewild はワイルドカード用の指定です。','issuewild applies to wildcard certificates.']],
  zone: [['Zone','省略された所有者名と複数行のレコードは対象外です。','Omitted owners and multi-line data are unsupported.']],
  headers: [['HTTP','同じ名前が複数あっても正常な場合があります。','Repeated names may be legitimate.']],
  csp: [['CSP','⚠ は同名の指定または読み取れない行です。','Warnings mark duplicate names or unparsed lines.']],
  cookies: [['Cookie','Set-Cookie を 1 行ずつ貼り付けます。','Paste one Set-Cookie per line.']],
  robots: [['robots.txt','ファイル上の順番で表示します。','Rules appear in file order.']],
  sitemap: [['XML','⚠ は不正な形式または URL の重複です。','Warnings indicate invalid structure or duplicate URLs.']],
  ogp: [['OGP','画像は外部から取り込みません。','Remote images are not loaded.']],
  socket: [['WSS','接続後すぐに切断します。','The connection closes immediately after opening.']],
  vlsm: [['VLSM','各ネットワークで 2 アドレスを予約します。','Reserves two addresses per network.']],
  cron: [['UTC','日曜は 0 または 7。数値と * , - / に対応します。','Sunday is 0 or 7. Supports numbers and * , - /.']],
  epoch: [['Unix','11 桁以上はミリ秒。単位を s、ms で指定できます。','11+ digits mean milliseconds. Append s or ms to specify units.']],
  v6split: [['CIDR','先頭の 256 件と末尾を表示します。','Shows the first 256 and last prefix.']],
  ipformat: [['IP','ネットワークバイト順で表示します。','Values are in network byte order.']],
  mss: [['MSS','追加ヘッダーなしなら 2 つ目の値は 0 です。','Use zero for no tunnel overhead.']],
  bdp: [['BDP','1 kB は 1,000 バイトです。','One kB equals 1,000 bytes.']],
  asncompare: [['ASN','IPv4 と IPv6 の数は広告プレフィックス数です。','IPv4 and IPv6 counts refer to announced prefixes.']],
  spf: [['SPF','IP 一覧からは末尾が ~all の設定を作ります。','IP lists produce a record ending in ~all.']],
  dmarc: [['DMARC','ポリシーだけでも作成できます。','The reporting address is optional.']],
  dkim: [['DKIM','バイト数は公開鍵データ全体の長さです。','Size covers the whole decoded key.']],
  bimi: [['BIMI','ロゴ URL は l タグで指定します。','The l tag identifies the logo URL.']],
  mtasts: [['MTA-STS','ポリシーを取得できない場合は横線が表示されます。','A dash indicates an unavailable policy.']],
  expiry: [['HTTPS','接続先が提示したサーバー証明書の有効期限です。ドメイン登録の更新日とは別です。','Expiration of the server certificate presented over HTTPS. Domain registration has a separate renewal date.']],
  aggregate: [['CIDR', '入力した範囲に含まれないアドレスは追加しません。', 'Only the addresses covered by the inputs are included.']],
  range: [['IP', '開始と終了の両方を含みます。', 'Both endpoints are included.']],
  overlap: [['CIDR', 'ホスト部分を除いたネットワーク同士を比較します。', 'Host bits are cleared before comparing the networks.']],
  ipv6format: [['IPv6', '表記が違っても同じ 128 ビットの値を表します。', 'Each form represents the same 128-bit address.']],
  mac: [['OUI', '登録先は端末のブランドと異なる場合があります。', 'The registrant can differ from the device brand.']],
  idn: [['IDN', '見た目が似た文字でも異なるドメインになることがあります。', 'Similar-looking characters can belong to different domains.']],
  url: [['URL', '入力先にはアクセスしません。', 'The entered URL is never visited.']],
  har: [['HAR', 'リクエストは並行するため、所要時間の合計は読み込み時間と異なります。', 'Requests can overlap. Total request time differs from page load time.']],
  resolvers: [['DoH', '測定元はこのサービスのサーバーです。経路やキャッシュで結果は変わります。', 'Measured from our server. Routes and cache state affect results.']],
  delegation: [['NS', '親から委任情報を取得できない場合は未確認と表示します。', 'An unavailable parent referral is marked unverified.']],

  ping: [
    delay,
    [
      'MTR',
      '経路上の各地点を繰り返し測ります。途中の地点だけ応答が少ない場合は、終点の損失率も確認してください。',
      'Samples each hop repeatedly. If an intermediate hop replies less often, check loss at the destination too.',
    ],
    [
      'MTU',
      '経路で一度に運べるパケットの大きさの目安です。無応答の場合は判定できないことがあります。',
      'An estimate of the largest packet the path can carry. Missing replies may prevent a conclusion.',
    ],
  ],
  quality: [
    delay,
    jitter,
    [
      'P95',
      '測定できた応答の 95% がこの時間以内に戻りました。中央値との差が大きいと、一時的な遅れが考えられます。',
      '95% of successful replies arrived within this time. A large gap from the median can indicate occasional delays.',
    ],
    loss,
  ],
  speed: [
    [
      'Mbps',
      '毎秒のメガビット数です。8 で割ると MB/s の目安になります。',
      'Megabits per second. Divide by eight for an approximate rate in MB/s.',
    ],
    [
      'Bufferbloat',
      '転送中に応答時間がどれだけ増えるかを見ます。通話しながらのダウンロードで遅れが出るときの目安です。',
      'Extra delay during transfers. Useful if calls lag while downloading.',
    ],
    loss,
  ],
  latency: [
    delay,
    [
      'HTTPS',
      '最初の接続後に 5 回測定し、中央の値で拠点を比較します。地理的に近い拠点が最速とは限りません。',
      'Regions are compared using the median of five requests after warm-up. The closest region may not be fastest.',
    ],
  ],
  clock: [
    [
      '± ms',
      '推定したずれより誤差の幅が大きい場合、進み・遅れの方向は判断できません。',
      'If uncertainty exceeds the estimated offset, the direction of the offset is unclear.',
    ],
    [
      'Stratum',
      '基準時計から何段離れているかを示します。実際の誤差の大きさではありません。',
      'Distance from a reference clock in synchronization steps. It does not measure the actual offset.',
    ],
    delay,
  ],
  dns: [ttl, v6, mx],
  dnssec: [
    [
      'DS',
      '親ゾーンに登録された鍵のダイジェストです。子ゾーンの DNSKEY と信頼をつなぎます。',
      'A key digest in the parent zone that links trust to the child zone’s DNSKEY.',
    ],
    [
      'DNSKEY',
      '署名の確認に使う公開鍵です。鍵の掲載だけで検証成功とは判断できません。',
      'Public keys used to check signatures. Publishing keys alone does not prove validation.',
    ],
    ['AD', '応答を検証できたとリゾルバーが示す印です。', 'The resolver indicates that it authenticated the answer.'],
  ],
  propagation: [
    ttl,
    [
      'A / AAAA',
      '移行先の IP を期待値に入れると、各拠点の回答に含まれるか比較できます。',
      'Enter the new IP as the expected value to check each region’s answer.',
    ],
  ],
  bgp: [asn, roa],
  rpki: [
    roa,
    [
      'maxLength',
      '許可される最長のプレフィックス長です。/24 までの場合、/25 はその許可の範囲外です。',
      'The longest authorized prefix length. A limit of /24 excludes /25.',
    ],
  ],
  ipinfo: [
    asn,
    [
      '± km',
      'IP から推定した位置の誤差の目安です。端末の現在地を示すものではありません。',
      'Approximate uncertainty of the IP location. It does not locate the device.',
    ],
  ],
  http: [
    [
      'TTFB',
      '最初のデータが届くまでの時間です。接続やサーバーの処理による待ち時間が含まれます。',
      'Time until the first byte arrives, including connection and server processing delays.',
    ],
    [
      '3xx / 4xx / 5xx',
      '転送先、要求内容や権限、サーバー側の順に確認します。エラー応答でも通信自体は成立しています。',
      'Check redirects for 3xx, the request and permissions for 4xx, and the server for 5xx. An error response still shows a reply arrived.',
    ],
  ],
  ssl: [
    san,
    [
      'TLS',
      '証明書の期限、接続先の名前、発行元までのつながりを確認します。',
      'Check expiry, host name coverage and the certificate chain to the issuer.',
    ],
  ],
  certificate: [
    san,
    [
      'SHA-256',
      '同じ証明書かどうかを照合する指紋です。有効期間内でも発行元の信頼性は別に確認してください。',
      'A fingerprint for comparing certificates. Check issuer trust separately from the validity period.',
    ],
  ],
  mail: [mx, auth],
  mailheader: [
    auth,
    [
      'Received',
      'メールが通過したサーバーの記録です。通常は下から上へたどります。',
      'Records mail server hops. Usually read from bottom to top.',
    ],
  ],
  ipv6: [v6, mx],
  check: [v6, mx, auth],
  vpn: [
    webrtc,
    [
      'DNS',
      'VPN が指定する DNS と照合してください。回線事業者と異なるだけでは漏えいと判断できません。',
      'Compare with your VPN’s expected resolver. A different provider alone does not prove a leak.',
    ],
  ],
  webrtc: [webrtc],
  dnsleak: [
    [
      'DNS',
      '表示されるのは問い合わせを中継したサーバーです。設定したサービスや VPN の仕様と比べてください。',
      'These are the resolvers that forwarded your queries. Compare them with the configured service or VPN.',
    ],
  ],
  subnet: [
    [
      'CIDR',
      '/ の後ろはネットワーク部のビット数です。数字が 1 増えるごとにアドレス数は半分になります。',
      'The number after the slash counts network bits. Each additional bit halves the address count.',
    ],
  ],
  transfer: [
    [
      'Mbps / MB/s',
      '100 Mbps は 12.5 MB/s に相当します。実際の転送時間は混雑などで変わります。',
      '100 Mbps equals 12.5 MB/s. Congestion can increase actual transfer times.',
    ],
  ],
  whois: [
    [
      'RDAP',
      '登録機関の公開情報です。登録者の詳細が省略されていても、未登録とは限りません。',
      'Public registry information. Missing registrant details do not imply an unregistered domain.',
    ],
  ],
  subdomains: [
    [
      'CT',
      '証明書の公開ログに記録された名前です。現在も稼働中とは限りません。',
      'Names recorded in certificate transparency logs. Some may no longer be active.',
    ],
  ],
  stack: [
    [
      'CDN',
      '配信を中継するサービスです。表示された事業者と実際の配信元が異なる場合があります。',
      'An intermediary serving content. The provider shown can differ from the origin host.',
    ],
  ],
  blacklist: [
    [
      'DNSBL',
      '一覧ごとに掲載の基準が異なります。照会不能の一覧は未掲載として数えません。',
      'Listing policies differ. Unavailable lists are not counted as clean.',
    ],
  ],
  conn: [
    [
      'TLS',
      'この端末と Cloudflare の間の通信方式です。配信元サーバーへの接続条件は分かりません。',
      'Describes the connection between this device and Cloudflare. The origin connection can differ.',
    ],
  ],
  port: [
    [
      'TCP',
      '接続拒否は相手からの応答があります。無応答なら経路やフィルタリングの影響も考えられます。',
      'Refusal means a reply arrived. A timeout can also result from routing or filtering.',
    ],
  ],
};
