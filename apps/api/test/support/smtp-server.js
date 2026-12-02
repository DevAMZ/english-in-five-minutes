import net from 'node:net';

// Servidor de pruebas limitado a loopback. Nunca entrega mensajes fuera del proceso.
export async function startSmtpServer({
  user = 'sender@example.invalid',
  password = 'test-password',
} = {}) {
  const sockets = new Set();
  const state = {
    messages: [],
    attempts: 0,
    authentications: 0,
    rejectAuthentication: false,
    rejectMessages: false,
    dropAfterAccept: false,
  };
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
    socket.setEncoding('utf8');
    socket.write('220 localhost SMTP test\r\n');
    let buffer = '',
      data = null,
      from = '',
      to = '',
      authenticated = false;
    socket.on('data', (chunk) => {
      buffer += chunk;
      let end;
      while ((end = buffer.indexOf('\r\n')) !== -1) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (data !== null) {
          if (line !== '.') {
            data.push(line.startsWith('..') ? line.slice(1) : line);
            continue;
          }
          state.attempts++;
          if (state.rejectMessages) socket.write('550 Privado: recipient rejected\r\n');
          else {
            state.messages.push({ from, to, raw: data.join('\r\n') });
            if (state.dropAfterAccept) {
              socket.destroy();
              data = null;
              continue;
            }
            socket.write('250 Message accepted\r\n');
          }
          data = null;
        } else if (/^EHLO /i.test(line)) {
          socket.write('250-localhost\r\n250-AUTH PLAIN\r\n250 8BITMIME\r\n');
        } else if (/^AUTH PLAIN /i.test(line)) {
          const credentials = Buffer.from(line.slice(11), 'base64').toString('utf8').split('\0');
          authenticated =
            !state.rejectAuthentication && credentials[1] === user && credentials[2] === password;
          state.authentications++;
          socket.write(
            authenticated ? '235 Authenticated\r\n' : '535 Privado: invalid credentials\r\n',
          );
        } else if (!authenticated && !/^QUIT/i.test(line)) {
          socket.write('530 Authentication required\r\n');
        } else if (/^MAIL FROM:/i.test(line)) {
          from = line.match(/<([^>]+)>/)?.[1];
          socket.write('250 OK\r\n');
        } else if (/^RCPT TO:/i.test(line)) {
          to = line.match(/<([^>]+)>/)?.[1];
          socket.write('250 OK\r\n');
        } else if (line === 'DATA') {
          data = [];
          socket.write('354 End with a dot\r\n');
        } else if (line === 'QUIT') socket.end('221 Bye\r\n');
        else socket.write('250 OK\r\n');
      }
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return Object.assign(state, {
    port: server.address().port,
    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  });
}

export function decodeQuotedPrintable(raw) {
  return Buffer.from(
    raw
      .replace(/=\r?\n/g, '')
      .replace(/=([A-F\d]{2})/gi, (_, code) => String.fromCharCode(parseInt(code, 16))),
    'latin1',
  ).toString('utf8');
}
