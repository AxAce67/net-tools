// Tests of the visitor's own connection, each on its own page under /me/<test>.
export const ME_TESTS = ['speed', 'quality', 'latency', 'clock', 'conn', 'vpn', 'dnsleak', 'webrtc', 'port'] as const;
type MeTest = (typeof ME_TESTS)[number];

export function isMeTest(value: string): value is MeTest {
  return (ME_TESTS as readonly string[]).includes(value);
}
