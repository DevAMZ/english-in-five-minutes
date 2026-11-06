import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import '../support/local-fetch-only.js';

test('El ejecutor local bloquea destinos HTTP externos antes de hacer la petición', () => {
  for (const url of ['https://example.invalid/test', 'http://example.invalid/test'])
    assert.throws(() => fetch(url), /petición HTTP externa/);
});

test('El ejecutor local permite loopback y bloquea sus redirecciones externas', async () => {
  const server = createServer((req, res) => {
    if (req.url === '/redirect') res.writeHead(302, { Location: 'https://example.invalid/test' });
    else res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{}');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const response = await fetch(base);
    assert.equal(response.status, 200);
    await response.arrayBuffer();
    await assert.rejects(() => fetch(base + '/redirect'));
  } finally {
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  }
});
