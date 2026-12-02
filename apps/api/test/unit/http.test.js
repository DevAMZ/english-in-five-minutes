import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
process.env.PORT = '0';
process.env.GOOGLE_CLIENT_ID = '';
const { createBroker } = await import('../../src/broker.js');
const { config } = await import('../../src/config.js');
let broker, base;
before(async () => {
  broker = createBroker({ logger: false });
  await broker.start();
  base = `http://127.0.0.1:${broker.getLocalService('gateway').server.address().port}/api`;
});
after(async () => {
  await broker?.stop();
});
test('El gateway no publica el servicio de base de datos ni acciones internas', async () => {
  for (const path of [
    '/db/procedure',
    '/db.procedure',
    '/mailer/passwordReset',
    '/mailer/documentPdf',
    '/$node/services',
  ]) {
    const response = await fetch(`${base}${path}`);
    assert.equal(response.status, 404, path);
  }
});
test('La cuenta anónima no recibe información de usuarios ni del dashboard', async () => {
  for (const path of ['/admin/users', '/admin/dashboard', '/admin/courses', '/admin/audit']) {
    const response = await fetch(`${base}${path}`);
    assert.equal(response.status, 401, path);
  }
});
test('Las operaciones de escritura rechazan otro origen', async () => {
  const response = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(response.status, 403);
});
test('Los errores de validación llegan en español sin revelar la consulta SQL', async () => {
  const response = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { Origin: config.origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: "' OR 1=1 --", password: 'abc' }),
  });
  const data = await response.json();
  assert.equal(response.status, 422);
  assert.ok(data.fields.email);
  assert.equal(Object.hasOwn(data, 'stack'), false);
  assert.equal(Object.hasOwn(data, 'sql'), false);
});
test('La sesión anónima puede consultarse sin conectarse a MySQL', async () => {
  const response = await fetch(`${base}/auth/me`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { user: null });
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('Sin ID de Google el login existente permanece disponible y no se intenta consultar Google ni MySQL', async () => {
  const settings = await fetch(`${base}/auth/google/config`);
  assert.deepEqual(await settings.json(), { enabled: false, clientId: null });
  const response = await fetch(`${base}/auth/google/challenge`, {
    method: 'POST',
    headers: { Origin: config.origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ purpose: 'login' }),
  });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).type, 'GOOGLE_NOT_CONFIGURED');
  assert.deepEqual(await (await fetch(`${base}/auth/me`)).json(), { user: null });
});
