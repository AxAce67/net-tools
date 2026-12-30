// Explicit offline packs. Do not store API responses, query strings or user input.
const version = 'net-tools-5-1';
const pages = [
  'lookup',
  'monitor',
  'settings',
  'subnet',
  'transfer',
  'certificate',
  'mailheader',
  ...[
    'ipv6format',
    'mac',
    'ipformat',
    'bdp',
    'mss',
    'vlsm',
    'range',
    'aggregate',
    'overlap',
    'idn',
    'zone',
    'headers',
    'csp',
    'cookies',
    'robots',
    'sitemap',
    'ogp',
    'dkim',
    'spf',
    'dmarc',
    'url',
  ].map((x) => 'tools/' + x),
];
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
async function prepare(locale) {
  const name = version + '-' + locale;
  const cache = await caches.open(name);
  const assets = new Set(['/oui.json', '/app-192.png', '/app-512.png', '/manifest.webmanifest', '/icon.svg']);
  const queue = pages.map((page) => '/' + locale + '/' + page);
  async function save(url, html = false) {
    const r = await fetch(url, { cache: 'reload', credentials: 'omit', redirect: 'error' });
    if (!r.ok) throw Error(url);
    if (html) {
      if (!r.headers.get('content-type')?.includes('text/html')) throw Error(url);
      const source = await r.clone().text();
      for (const m of source.matchAll(/(?:src|href)="(\/_next\/static\/[^"<>]+)"/g)) assets.add(m[1]);
    }
    await cache.put(url, r);
  }
  await Promise.all(
    [1, 2, 3].map(async () => {
      while (queue.length) await save(queue.pop(), true);
    }),
  );
  const files = [...assets];
  await Promise.all(
    [1, 2, 3, 4].map(async () => {
      while (files.length) await save(files.pop());
    }),
  );
  await cache.put('/' + locale + '/offline-ready', new Response('ok'));
  for (const old of await caches.keys())
    if (old.startsWith('net-tools-') && old.endsWith('-' + locale) && old !== name) await caches.delete(old);
}
self.addEventListener('message', (e) => {
  if (e.data === 'activate') return e.waitUntil(self.skipWaiting());
  if (!['ja', 'en'].includes(e.data)) return;
  e.waitUntil(
    prepare(e.data).then(
      () => e.ports[0].postMessage(true),
      () => e.ports[0].postMessage(false),
    ),
  );
});
self.addEventListener('fetch', (e) => {
  const r = e.request,
    u = new URL(r.url);
  if (u.origin !== location.origin || r.method !== 'GET' || u.pathname.startsWith('/api/') || r.headers.has('RSC')) return;
  if (r.mode === 'navigate') {
    e.respondWith(
      fetch(r).catch(async () => {
        const l = u.pathname.split('/')[1] === 'en' ? 'en' : 'ja';
        return (
          (await caches.match(u.pathname, { ignoreVary: true })) ||
          (await caches.match('/' + l + '/lookup', { ignoreVary: true })) ||
          (await caches.match('/en/lookup', { ignoreVary: true })) ||
          (await caches.match('/ja/lookup', { ignoreVary: true })) ||
          new Response('Offline · オフライン', { headers: { 'Content-Type': 'text/plain;charset=utf-8' } })
        );
      }),
    );
  } else if (
    u.pathname.startsWith('/_next/static/') ||
    ['/oui.json', '/manifest.webmanifest', '/icon.svg', '/app-192.png', '/app-512.png'].includes(u.pathname)
  ) {
    e.respondWith(fetch(r).catch(async () => (await caches.match(r, { ignoreVary: true })) || Response.error()));
  }
});
