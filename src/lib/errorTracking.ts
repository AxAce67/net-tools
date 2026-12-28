import type { ErrorEvent } from '@sentry/nextjs';

// Errors go to the self-hosted GlitchTip (errors.aki.sh). The DSN is public by design.
const ERROR_TRACKING_DSN = 'https://a2227d2ef7e241b4a510bace349d3e59@errors.aki.sh/5';

// Lookups carry visitors' IPs and the names they typed, so none of that may leave:
// no query strings, no headers or cookies, and addresses in messages are masked.
// (IPv6: any run of hex groups with two or more colons, so shortened forms such as fe80::1 and ::1 count too.)
const IP = /\b(?:\d{1,3}\.){3}\d{1,3}\b|(?<![\w:])(?=[0-9a-f]*:[0-9a-f]*:)[0-9a-f:]*[0-9a-f](?![\w:])/gi;

export const maskAddresses = (text: string) => text.replace(IP, '[ip]').slice(0, 300);

function scrub(event: ErrorEvent): ErrorEvent {
  delete event.user;
  delete event.breadcrumbs;
  delete event.extra;
  if (event.request) event.request = { method: event.request.method, url: event.request.url?.split(/[?#]/)[0] };
  for (const e of event.exception?.values ?? []) if (e.value) e.value = maskAddresses(e.value);
  if (event.message) event.message = maskAddresses(event.message);
  return event;
}

export const errorTrackingOptions = {
  dsn: ERROR_TRACKING_DSN,
  dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
  maxBreadcrumbs: 0,
  tracesSampleRate: 0,
  beforeSend: scrub,
  enabled: process.env.NODE_ENV === 'production',
};
