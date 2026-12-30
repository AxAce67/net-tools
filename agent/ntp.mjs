import { createSocket } from 'node:dgram';

// The JP agent shares the web host's clock. Only the fixed remote peers
// are used, never the caller's query or a hostname from a request.
export async function remoteClocks(privateNetwork = false) {
  const [sg, us] = await Promise.all([
    ntp(privateNetwork ? '100.86.185.117' : 'ntp-sg.aki.sh').catch(() => null),
    ntp(privateNetwork ? '100.94.118.109' : 'ntp-us.aki.sh').catch(() => null),
  ]);
  return { sg, us };
}

// Only the fixed time service can be queried. Bind the reply to this request.
function ntp(host) {
  return new Promise((resolve, reject) => {
    const socket = createSocket('udp4');
    let closed = false;
    function finish(success) {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      socket.close();
      if (success) resolve(success);
      else reject(Error('lookup_failed'));
    }
    const timer = setTimeout(finish, 3000);
    socket.on('error', () => finish());
    const packet = Buffer.alloc(48);
    packet[0] = 0x23;
    let sent = 0;
    socket.on('message', (data) => {
      const end = Date.now();
      if (
        data.length < 48 ||
        (data[0] & 7) !== 4 ||
        data[0] >> 6 === 3 ||
        data[1] < 1 ||
        data[1] > 15 ||
        !data.subarray(24, 32).equals(packet.subarray(40))
      )
        return;
      // Use the NTP era nearest this request, including after the 2036 wrap.
      const read = (i) => {
        const seconds = data.readUInt32BE(i) - 2208988800 + data.readUInt32BE(i + 4) / 2 ** 32;
        return (seconds + Math.round((sent / 1000 - seconds) / 2 ** 32) * 2 ** 32) * 1000;
      };
      if (!data.readBigUInt64BE(32) || !data.readBigUInt64BE(40)) return;
      finish({ sent, received: read(32), transmitted: read(40), end, stratum: data[1] });
    });
    socket.connect(123, host, () => {
      if (closed) return;
      sent = Date.now();
      packet.writeUInt32BE((Math.floor(sent / 1000) + 2208988800) >>> 0, 40);
      packet.writeUInt32BE(Math.floor(((sent % 1000) * 2 ** 32) / 1000), 44);
      socket.send(packet);
    });
  });
}
