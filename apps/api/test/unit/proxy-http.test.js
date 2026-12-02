import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { ServiceBroker } from 'moleculer';
import { SignJWT } from 'jose';

process.env.NETLIFY_PROXY_SECRET = 'test-only-proxy-key-'.repeat(4);
const { default: gateway } = await import('../../src/services/gateway.service.js');
const { config } = await import('../../src/config.js');
let broker, base;
before(async () => {
  broker = new ServiceBroker({ logger: false });
  broker.createService({
    name: 'auth',
    actions: { googleChallenge: (ctx) => ({ ip: ctx.meta.ip }) },
  });
  for (const name of ['academy', 'booking', 'payments', 'learning', 'assessments', 'documents'])
    broker.createService({ name });
  broker.createService({ ...gateway, settings: { ...gateway.settings, port: 0, ip: '127.0.0.1' } });
  await broker.start();
  base = `http://127.0.0.1:${broker.getLocalService('gateway').server.address().port}/api`;
});
after(() => broker?.stop());

function challenge(headers = {}) {
  return fetch(`${base}/auth/google/challenge`, {
    method: 'POST',
    headers: { Origin: config.origin, 'Content-Type': 'application/json', ...headers },
    body: '{}',
  });
}

test('El gateway transmite a la acción la IP del proxy verificado', async () => {
  const token = await new SignJWT({ site_url: config.origin, deploy_context: 'production' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('netlify')
    .setExpirationTime('1m')
    .sign(Buffer.from(config.netlifyProxySecret));
  const response = await challenge({
    'x-nf-sign': token,
    'x-nf-client-connection-ip': '203.0.113.25',
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).ip, '203.0.113.25');
});

test('El gateway conserva la IP del socket para solicitudes directas y rechaza firmas falsas', async () => {
  const direct = await challenge({
    'x-forwarded-for': '203.0.113.25',
    'x-nf-client-connection-ip': '203.0.113.25',
  });
  assert.equal(direct.status, 200);
  assert.equal((await direct.json()).ip, '127.0.0.1');
  const forged = await challenge({
    'x-nf-sign': 'forged',
    'x-nf-client-connection-ip': '203.0.113.25',
  });
  assert.equal(forged.status, 403);
  assert.equal((await forged.json()).type, 'PROXY_SIGNATURE_INVALID');
});
