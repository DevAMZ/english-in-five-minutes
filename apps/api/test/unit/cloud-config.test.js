import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createSecureContext, rootCertificates } from 'node:tls';
import { loadApiEnvironment } from '../../src/lib/environment.js';
import { databaseTls } from '../../src/lib/database-tls.js';

async function temporary(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'eifm-config-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

test('Seleccionar otro archivo no completa sus secretos con los del entorno local', async (t) => {
  const directory = await temporary(t);
  await writeFile(path.join(directory, '.env'), 'DB_HOST=local\nSMTP_PASSWORD=local-only\n');
  await writeFile(path.join(directory, '.env.aiven'), 'DB_HOST=cloud\n');
  const env = { API_ENV_FILE: '.env.aiven' };
  assert.equal(loadApiEnvironment(directory, env), path.join(directory, '.env.aiven'));
  assert.equal(env.DB_HOST, 'cloud');
  assert.equal(env.SMTP_PASSWORD, undefined);
});

test('Un archivo explícito inexistente falla sin recurrir al archivo local', async (t) => {
  const directory = await temporary(t);
  await writeFile(path.join(directory, '.env'), 'DB_HOST=local\n');
  const env = { API_ENV_FILE: '.env.missing' };
  assert.throws(() => loadApiEnvironment(directory, env), /API_ENV_FILE/);
  assert.equal(env.DB_HOST, undefined);
});

test('Las variables del servidor tienen prioridad y las contraseñas citadas conservan sus caracteres', async (t) => {
  const directory = await temporary(t);
  const file = path.join(directory, 'cloud settings.env');
  await writeFile(file, 'DB_HOST=from-file\nDB_PASSWORD="value # with spaces"\n');
  const env = { API_ENV_FILE: file, DB_HOST: 'from-host' };
  loadApiEnvironment(directory, env);
  assert.equal(env.DB_HOST, 'from-host');
  assert.equal(env.DB_PASSWORD, 'value # with spaces');
});

test('La carga predeterminada conserva .env y permite variables del servidor sin archivo', async (t) => {
  const directory = await temporary(t);
  const env = { DB_HOST: 'server' };
  assert.doesNotThrow(() => loadApiEnvironment(directory, env));
  await writeFile(path.join(directory, '.env'), 'DB_HOST=local\nDB_PORT=3306\n');
  loadApiEnvironment(directory, env);
  assert.equal(env.DB_HOST, 'server');
  assert.equal(env.DB_PORT, '3306');
});

test('MySQL local conserva la conexión sin TLS y rechaza opciones de cifrado contradictorias', () => {
  assert.deepEqual(databaseTls({}), {});
  assert.deepEqual(databaseTls({ DB_TLS: 'false' }), {});
  assert.throws(() => databaseTls({ DB_TLS: 'tru' }), /DB_TLS/);
  assert.throws(() => databaseTls({ DB_TLS_CA_FILE: 'private.pem' }), /DB_TLS/);
});

test('TLS exige certificado confiable y verificación de identidad incluso sin CA personalizada', () => {
  const { ssl } = databaseTls({ DB_TLS: 'true' });
  assert.equal(ssl.rejectUnauthorized, true);
  assert.equal(ssl.verifyIdentity, true);
  assert.doesNotThrow(() => createSecureContext(ssl));
});

test('El certificado CA se resuelve desde el entorno seleccionado y permite crear un contexto TLS', async (t) => {
  const directory = await temporary(t);
  await writeFile(path.join(directory, 'ca.pem'), rootCertificates[0]);
  const { ssl } = databaseTls({ DB_TLS: 'true', DB_TLS_CA_FILE: 'ca.pem' }, directory);
  assert.equal(ssl.ca, rootCertificates[0]);
  assert.equal(ssl.rejectUnauthorized, true);
  assert.equal(ssl.verifyIdentity, true);
  assert.doesNotThrow(() => createSecureContext(ssl));
});

test('Una CA ausente, vacía o dañada impide arrancar sin filtrar su contenido', async (t) => {
  const directory = await temporary(t);
  for (const content of [
    null,
    '',
    'private-value',
    '-----BEGIN CERTIFICATE-----\nprivate-value\n-----END CERTIFICATE-----',
  ]) {
    if (content !== null) await writeFile(path.join(directory, 'ca.pem'), content);
    assert.throws(
      () => databaseTls({ DB_TLS: 'true', DB_TLS_CA_FILE: 'ca.pem' }, directory),
      (error) =>
        error.message.includes('DB_TLS_CA_FILE') && !error.message.includes('private-value'),
    );
  }
});
