export const methods = {
  ip: ['Your IP', ''],
  ipinfo: ['IP / domain', '1.1.1.1'],
  dns: ['Domain / IP', 'aki.sh'],
  dnssec: ['Domain', 'aki.sh'],
  ssl: ['TLS host', 'aki.sh'],
  http: ['HTTP(S) URL', 'https://aki.sh'],
  whois: ['Domain / IP / AS', 'aki.sh'],
  bgp: ['AS / IP / domain', 'AS13335'],
  rpki: ['IP or prefix + asn', '1.1.1.1'],
} as const;
export type Method = keyof typeof methods;
export const quota = 30;
export function apiUrl(method: Method, q: string, asn = '') {
  const args = new URLSearchParams();
  if (method !== 'ip') args.set('q', q.trim());
  if (method === 'rpki' && asn.trim()) args.set('asn', asn.trim());
  return '/api/v1/' + method + (args.size ? '?' + args : '');
}
export function spec() {
  const headers = Object.fromEntries(
    ['X-RateLimit-Limit', 'X-RateLimit-Remaining'].map((name) => [name, { schema: { type: 'integer' } }]),
  );
  return {
    openapi: '3.1.0',
    info: {
      title: 'net.aki.sh',
      version: '1.0.0',
      description: 'GET only. Shared per-IP budget of 30 calls per rolling minute per process. Upstream tool limits also apply.',
    },
    servers: [{ url: 'https://net.aki.sh/api/v1' }],
    paths: Object.fromEntries(
      Object.entries(methods).map(([key, [summary, example]]) => [
        '/' + key,
        {
          get: {
            operationId: key,
            summary,
            parameters:
              key === 'ip'
                ? []
                : [
                    { name: 'q', in: 'query', required: true, schema: { type: 'string' }, example },
                    ...(key === 'rpki'
                      ? [
                          {
                            name: 'asn',
                            in: 'query',
                            description: 'Required for a prefix',
                            schema: { type: 'string' },
                            example: '13335',
                          },
                        ]
                      : []),
                  ],
            responses: Object.fromEntries(
              ['200', '400', '422', '429', 'default'].map((code) => [
                code,
                {
                  description: code === '200' ? 'Success' : code === '429' ? 'Rate limited' : 'Diagnostic error',
                  headers,
                  content: {
                    'application/json': {
                      schema: {
                        type: 'object',
                        required: ['ok', code === '200' ? 'data' : 'error'],
                        properties: {
                          ok: { const: code === '200' },
                          ...(code === '200' ? { data: { type: 'object' } } : { error: { type: 'string' } }),
                        },
                      },
                    },
                  },
                },
              ]),
            ),
          },
        },
      ]),
    ),
  };
}
