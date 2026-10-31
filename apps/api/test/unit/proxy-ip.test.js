import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SignJWT } from 'jose';
import { requestIp } from '../../src/lib/proxy-ip.js';

const secret = 'test-only-netlify-key-'.repeat(4);
const origin = 'https://academy.example';
const options = { secret, origin };
const request = (headers = {}) => ({ headers, socket: { remoteAddress: '127.0.0.1' } });
async function signed(payload = {}, key = secret, algorithm = 'HS256') {
  return new SignJWT({
    iss: 'netlify',
    exp: Math.floor(Date.now() / 1000) + 60,
    site_url: origin,
    deploy_context: 'production',
    ...payload,
  })
    .setProtectedHeader({ alg: algorithm })
    .sign(Buffer.from(key));
}

test('Las cabeceras reenviadas sin firma no sustituyen a la IP real de la conexión', async () => {
  const req = request({
    'x-forwarded-for': '203.0.113.1',
    'x-real-ip': '203.0.113.2',
    'x-nf-client-connection-ip': '203.0.113.3',
  });
  assert.equal(await requestIp(req, options), '127.0.0.1');
  req.headers['x-nf-sign'] = 'arbitrary';
  assert.equal(await requestIp(req), '127.0.0.1');
});

test('Una firma válida del sitio permite usar IPv4, IPv6 y normalizar IPv4 mapeada', async () => {
  const token = await signed();
  for (const [input, expected] of [
    ['203.0.113.8', '203.0.113.8'],
    ['2001:db8::5', '2001:db8::5'],
    ['::ffff:203.0.113.8', '203.0.113.8'],
  ]) {
    assert.equal(
      await requestIp(request({ 'x-nf-sign': token, 'x-nf-client-connection-ip': input }), options),
      expected,
    );
  }
});

test('Una firma alterada, otra clave o un algoritmo distinto son rechazados sin filtrar datos', async () => {
  for (const token of [
    'invalid',
    await signed({}, 'different-key-'.repeat(8)),
    await signed({}, secret, 'HS512'),
  ]) {
    await assert.rejects(
      () =>
        requestIp(
          request({ 'x-nf-sign': token, 'x-nf-client-connection-ip': '203.0.113.8' }),
          options,
        ),
      (error) => {
        assert.equal(error.code, 403);
        assert.equal(error.type, 'PROXY_SIGNATURE_INVALID');
        assert.ok(!error.message.includes(token));
        assert.ok(!error.message.includes(secret));
        return true;
      },
    );
  }
});

test('El emisor, el sitio, el contexto y la caducidad se verifican además de la firma', async () => {
  for (const payload of [
    { iss: 'other' },
    { site_url: 'https://other.example' },
    { deploy_context: 'deploy-preview' },
    { exp: Math.floor(Date.now() / 1000) - 60 },
    { exp: undefined },
    { site_url: undefined },
    { deploy_context: undefined },
  ]) {
    await assert.rejects(
      () =>
        signed(payload).then((token) =>
          requestIp(
            request({ 'x-nf-sign': token, 'x-nf-client-connection-ip': '203.0.113.8' }),
            options,
          ),
        ),
      (error) => error.type === 'PROXY_SIGNATURE_INVALID',
    );
  }
});

test('Una firma válida no permite listas, valores ausentes ni entradas SQL como dirección IP', async () => {
  const token = await signed();
  for (const ip of [undefined, '', '203.0.113.8, 203.0.113.9', ['203.0.113.8'], "' OR 1=1 --"]) {
    await assert.rejects(
      () => requestIp(request({ 'x-nf-sign': token, 'x-nf-client-connection-ip': ip }), options),
      (error) => error.type === 'PROXY_SIGNATURE_INVALID',
    );
  }
});
