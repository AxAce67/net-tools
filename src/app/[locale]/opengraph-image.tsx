import { ImageResponse } from 'next/og';

// The preview shown when a link is shared: the site's own colours.
// Latin text only, so the default font covers it.
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'net.aki.sh — network tools';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 96, background: '#f4f6fb', color: '#1b1d22' }}>
        <div style={{ fontSize: 88, fontWeight: 700 }}>net.aki.sh</div>
        <div style={{ fontSize: 40, marginTop: 24, color: '#5a606c' }}>IP, DNS, WHOIS, SSL, ping, speed test and more</div>
        <div style={{ display: 'flex', marginTop: 56, fontSize: 30, color: '#2459d6' }}>Osaka · Phoenix · Singapore</div>
      </div>
    ),
    size,
  );
}
