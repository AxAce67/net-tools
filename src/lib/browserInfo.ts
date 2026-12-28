// What this browser tells every site about the device. Read in the browser and
// only shown there.

export type BrowserInfo = {
  browser: string | null;
  system: string | null;
  userAgent: string;
  languages: string;
  timezone: string;
  screen: string;
  window: string;
  colours: string;
  touchPoints: number;
  threads: number | null;
  memory: number | null;
  graphics: string | null;
  network: string | null;
  dark: boolean;
  lessMotion: boolean;
  cookies: boolean;
  doNotTrack: boolean;
  gpc: boolean | null;
};

/** Name and main version of the browser, and the system, from a user agent string. */
export function readUserAgent(ua: string): { browser: string | null; system: string | null } {
  const browsers: [RegExp, string][] = [
    [/Edg(?:A|iOS)?\/(\d+)/, 'Edge'],
    [/OPR\/(\d+)/, 'Opera'],
    [/SamsungBrowser\/(\d+)/, 'Samsung Internet'],
    [/(?:Firefox|FxiOS)\/(\d+)/, 'Firefox'],
    [/(?:Chrome|CriOS)\/(\d+)/, 'Chrome'],
    [/Version\/(\d+)[\d.]* (?:Mobile\/\S+ )?Safari/, 'Safari'],
  ];
  const systems: [RegExp, string][] = [
    [/iPad/, 'iPadOS'],
    [/iPhone|iPod/, 'iOS'],
    [/Android/, 'Android'],
    [/CrOS/, 'ChromeOS'],
    [/Macintosh/, 'macOS'],
    [/Windows/, 'Windows'],
    [/Linux/, 'Linux'],
  ];
  const found = browsers.map(([pattern, name]) => [pattern.exec(ua)?.[1], name]).find(([version]) => version);
  return { browser: found ? `${found[1]} ${found[0]}` : null, system: systems.find(([pattern]) => pattern.test(ua))?.[1] ?? null };
}

function graphics(): string | null {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const names = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = gl ? String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : null;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return null;
  }
}

export function readBrowser(): BrowserInfo {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean; deviceMemory?: number; connection?: { effectiveType?: string; downlink?: number; rtt?: number } };
  const link = nav.connection;
  const matches = (query: string) => matchMedia(query).matches;
  return {
    ...readUserAgent(nav.userAgent),
    userAgent: nav.userAgent,
    languages: (nav.languages ?? [nav.language]).join(', '),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    screen: `${screen.width} × ${screen.height}, ${window.devicePixelRatio}x`,
    window: `${window.innerWidth} × ${window.innerHeight}`,
    colours: `${screen.colorDepth} bit${matches('(color-gamut: p3)') ? ', P3' : ''}${matches('(dynamic-range: high)') ? ', HDR' : ''}`,
    touchPoints: nav.maxTouchPoints,
    threads: nav.hardwareConcurrency ?? null,
    memory: nav.deviceMemory ?? null,
    graphics: graphics(),
    network: link?.effectiveType ? [link.effectiveType, link.downlink && `${link.downlink} Mbps`, link.rtt && `${link.rtt} ms`].filter(Boolean).join(', ') : null,
    dark: matches('(prefers-color-scheme: dark)'),
    lessMotion: matches('(prefers-reduced-motion: reduce)'),
    cookies: nav.cookieEnabled,
    doNotTrack: nav.doNotTrack === '1',
    gpc: typeof nav.globalPrivacyControl === 'boolean' ? nav.globalPrivacyControl : null,
  };
}
