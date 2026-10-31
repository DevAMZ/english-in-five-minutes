import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';
import bcrypt from 'bcrypt';
import { createGoogleTokens, testGoogleClientId } from '../support/google-tokens.js';
import { testAccount } from '../support/mysql-account.js';

process.env.GOOGLE_CLIENT_ID = testGoogleClientId;
process.env.MAIL_TRANSPORT = 'file';
const { config, projectRoot } = await import('../../src/config.js');
const { createBroker } = await import('../../src/broker.js');
const { createDatabasePool } = await import('../../src/repositories/pool.js');
const { executeProcedure, first } = await import('../../src/repositories/procedures.js');
const { sqlStatements } = await import('../../src/lib/sql-script.js');
const { newToken, hash } = await import('../../src/lib/security.js');

const suffix = randomBytes(6).toString('hex'),
  database = `eifm_test_${suffix}`,
  username = database;
const runtimeConfig = {
  ...config.db,
  database,
  user: username,
  password: randomBytes(24).toString('hex'),
};
const tokens = createGoogleTokens(),
  password = 'Contraseña Google de prueba 123';
let admin, runtime, passwordHash;
before(async () => {
  admin = await mysql.createConnection({
    ...config.db,
    database: undefined,
    user: process.env.DB_ADMIN_USER || 'root',
    password: process.env.DB_ADMIN_PASSWORD || '',
  });
  await admin.query(
    `CREATE DATABASE ${mysql.escapeId(database)} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
  );
  await admin.changeUser({ database });
  const directory = path.join(projectRoot, 'database/migrations');
  for (const file of (await readdir(directory)).filter((file) => file.endsWith('.sql')).sort())
    for (const statement of sqlStatements(await readFile(path.join(directory, file), 'utf8')))
      await admin.query(statement);
  const account = testAccount(username);
  await admin.query(`CREATE USER ${account} IDENTIFIED BY ${mysql.escape(runtimeConfig.password)}`);
  await admin.query(`GRANT EXECUTE ON ${mysql.escapeId(database)}.* TO ${account}`);
  runtime = createDatabasePool(runtimeConfig);
  passwordHash = await bcrypt.hash(password, 12);
});
beforeEach(async () => {
  // Aislamiento de escenarios HTTP exclusivamente en esta base temporal.
  await admin.execute('DELETE FROM request_limits');
  await admin.execute('DELETE FROM auth_failures');
});
after(async () => {
  await runtime?.end();
  if (admin) {
    if (!/^eifm_test_[a-f0-9]{12}$/.test(database)) throw new Error('Nombre de prueba inesperado.');
    await admin.query(`DROP DATABASE IF EXISTS ${mysql.escapeId(database)}`);
    await admin.query(`DROP USER IF EXISTS ${testAccount(username)}`);
    await admin.end();
  }
});

const procedure = async (name, params) => first(await executeProcedure(runtime, name, params));
async function start(t) {
  const broker = createBroker({ logger: false });
  const db = broker.getLocalService('db');
  await db.pool.end();
  db.pool = createDatabasePool(runtimeConfig);
  broker.getLocalService('gateway').settings.port = 0;
  broker.getLocalService('auth').verifyGoogle = tokens.verify;
  await broker.start();
  t.after(() => broker.stop());
  const base = `http://127.0.0.1:${broker.getLocalService('gateway').server.address().port}/api`;
  return function browser() {
    const cookies = new Map();
    return {
      cookies,
      async request(route, body, origin = config.origin) {
        const response = await fetch(`${base}${route}`, {
          method: body ? 'POST' : 'GET',
          headers: {
            Origin: origin,
            Cookie: [...cookies].map(([key, value]) => `${key}=${value}`).join('; '),
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        for (const cookie of response.headers.getSetCookie()) {
          const [key, value] = cookie.split(';')[0].split('=');
          if (value) cookies.set(key, value);
          else cookies.delete(key);
        }
        return { status: response.status, data: await response.json(), headers: response.headers };
      },
      async challenge(purpose = 'login', currentPassword) {
        const result = await this.request('/auth/google/challenge', {
          purpose,
          ...(currentPassword ? { password: currentPassword } : {}),
        });
        assert.equal(result.status, 200);
        return result.data.nonce;
      },
      async google(claims = {}, profile = {}) {
        const nonce = await this.challenge();
        return this.request('/auth/google/login', {
          credential: tokens.issue({ ...claims, nonce }),
          ...profile,
        });
      },
    };
  };
}

async function createUser(email, role = 'student') {
  const user = await procedure('sp_auth_signup', ['José', 'Pérez', email, null, passwordHash]);
  if (role !== 'student')
    await admin.execute('UPDATE users SET role = ? WHERE id = ?', [role, user.id]);
  return user.id;
}

test('HTTP y Google: registro sin contraseña, alumno, cookie de sesión y acceso posterior por sub', async (t) => {
  const browser = await start(t),
    client = browser();
  const settings = await client.request('/auth/google/config');
  assert.equal(settings.data.clientId, testGoogleClientId);
  assert.deepEqual(Object.keys(settings.data).sort(), ['clientId', 'enabled']);
  const signed = await client.google();
  assert.equal(signed.status, 200);
  assert.equal(signed.data.user.role, 'student');
  assert.equal(signed.data.user.first_name, 'María José');
  assert.equal(Number.isInteger(signed.data.user.id), true);
  assert.equal('password_hash' in signed.data.user, false);
  assert.equal('credential' in signed.data, false);
  assert.match(signed.headers.get('set-cookie'), /HttpOnly/);
  assert.match(signed.headers.get('set-cookie'), /Max-Age=0/);
  const [[row]] = await admin.execute('SELECT password_hash FROM users WHERE id = ?', [
    signed.data.user.id,
  ]);
  assert.equal(row.password_hash, null);
  assert.equal((await client.request('/auth/google/status')).data.hasPassword, false);
  const other = browser();
  const returning = await other.google({
    email: 'changed-google@example.invalid',
    given_name: undefined,
    family_name: undefined,
  });
  assert.equal(returning.status, 200);
  assert.equal(returning.data.user.id, signed.data.user.id);
  assert.equal(returning.data.user.email, 'google@example.invalid');
  assert.equal(
    (await browser().request('/auth/login', { email: 'google@example.invalid', password })).status,
    401,
  );
});

test('Recargar el botón reutiliza el desafío sin extender su vencimiento y solo consume el presupuesto técnico', async (t) => {
  const browser = await start(t),
    client = browser();
  const nonce = await client.challenge();
  const binding = client.cookies.get('eifm_google');
  // Se acerca el vencimiento para demostrar que las recargas no lo reinician.
  await admin.execute(
    'UPDATE google_challenges SET expires_at = UTC_TIMESTAMP() + INTERVAL 60 SECOND WHERE nonce_hash = ?',
    [hash(nonce)],
  );
  for (let index = 0; index < 12; index++) {
    const response = await client.request('/auth/google/challenge', { purpose: 'login' });
    assert.equal(response.status, 200);
    assert.equal(response.data.nonce, nonce);
    assert.ok(response.data.expiresIn > 0 && response.data.expiresIn <= 60);
    assert.equal(response.headers.getSetCookie().length, 0);
    assert.equal(client.cookies.get('eifm_google'), binding);
  }
  const [[counter]] = await admin.execute('SELECT hits FROM request_limits WHERE scope_hash = ?', [
    hash('google-post:127.0.0.1'),
  ]);
  assert.equal(counter.hits, 13);
  const credential = tokens.issue({
    sub: 'reload-google',
    email: 'reload-google@example.invalid',
    nonce,
  });
  assert.equal((await client.request('/auth/google/login', { credential })).status, 200);
  const captured = browser();
  captured.cookies.set('eifm_google', binding);
  assert.equal(
    (await captured.request('/auth/google/login', { credential })).data.type,
    'GOOGLE_CHALLENGE_INVALID',
  );
  await admin.execute(
    'UPDATE google_challenges SET expires_at = UTC_TIMESTAMP() - INTERVAL 1 SECOND WHERE nonce_hash = ?',
    [hash(nonce)],
  );
  const fresh = await captured.challenge();
  assert.notEqual(fresh, nonce);
  assert.notEqual(captured.cookies.get('eifm_google'), binding);
});

test('El clientId público no permite autenticarse y la configuración no expone secretos del servidor', async (t) => {
  const browser = await start(t),
    client = browser();
  const configuration = await client.request('/auth/google/config');
  assert.deepEqual(configuration.data, { enabled: true, clientId: testGoogleClientId });
  await client.challenge();
  const response = await client.request('/auth/google/login', { credential: testGoogleClientId });
  assert.ok([400, 422].includes(response.status));
  assert.equal((await client.request('/auth/me')).data.user, null);
  assert.equal(JSON.stringify(configuration.data).includes('client_secret'), false);
  assert.equal(JSON.stringify(configuration.data).includes('SMTP_PASSWORD'), false);
});

test('HTTP: un correo existente no se fusiona; el superadministrador vincula con contraseña sin perder sus permisos', async (t) => {
  const email = 'google-admin@example.invalid',
    id = await createUser(email, 'superadmin');
  const browser = await start(t),
    anon = browser(),
    owner = browser();
  const blocked = await anon.google({ sub: 'existing-admin', email });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.data.type, 'GOOGLE_LINK_REQUIRED');
  assert.equal((await owner.request('/auth/login', { email, password })).status, 200);
  assert.equal(
    (await owner.request('/auth/google/challenge', { purpose: 'link', password: 'incorrecta' }))
      .status,
    400,
  );
  assert.equal((await owner.request('/auth/me')).data.user.id, id);
  let nonce = await owner.challenge('link', password);
  const mismatched = await owner.request('/auth/google/link', {
    credential: tokens.issue({ sub: 'existing-admin', email: 'other@example.invalid', nonce }),
  });
  assert.equal(mismatched.data.type, 'GOOGLE_EMAIL_MISMATCH');
  nonce = await owner.challenge('link', password);
  assert.equal(
    (
      await owner.request('/auth/google/link', {
        credential: tokens.issue({ sub: 'existing-admin', email, nonce }),
      })
    ).status,
    200,
  );
  assert.deepEqual((await owner.request('/auth/google/status')).data, {
    linked: true,
    hasPassword: true,
  });
  const signed = await browser().google({ sub: 'existing-admin', email });
  assert.equal(signed.data.user.id, id);
  assert.equal(signed.data.user.role, 'superadmin');
  const [[row]] = await admin.execute('SELECT COUNT(*) AS total FROM users WHERE email = ?', [
    email,
  ]);
  assert.equal(row.total, 1);
});

test('Una identidad no se vincula a dos usuarios y un intento de vinculación no sirve para iniciar sesión', async (t) => {
  const email = 'identity-collision@example.invalid',
    id = await createUser(email);
  const browser = await start(t),
    owner = browser(),
    anon = browser();
  assert.equal((await owner.request('/auth/login', { email, password })).status, 200);
  let nonce = await owner.challenge('link', password);
  anon.cookies.set('eifm_google', owner.cookies.get('eifm_google'));
  const credential = tokens.issue({ sub: 'existing-admin', email, nonce });
  assert.equal(
    (await anon.request('/auth/google/login', { credential })).data.type,
    'GOOGLE_CHALLENGE_INVALID',
  );
  assert.equal(
    (await owner.request('/auth/google/link', { credential })).data.type,
    'GOOGLE_ALREADY_LINKED',
  );
  assert.equal((await procedure('sp_google_status', [id])).linked, 0);
  nonce = await owner.challenge('link', password);
  assert.equal(
    (
      await owner.request('/auth/google/link', {
        credential: tokens.issue({ sub: 'collision-owner', email, nonce }),
      })
    ).status,
    200,
  );
  nonce = await owner.challenge('link', password);
  assert.equal(
    (
      await owner.request('/auth/google/link', {
        credential: tokens.issue({ sub: 'another-owner', email, nonce }),
      })
    ).data.type,
    'GOOGLE_ALREADY_LINKED',
  );
});

test('HTTP: nombres incompletos se completan antes de crear la cuenta, con el mismo intento aún vigente', async (t) => {
  const browser = await start(t),
    client = browser(),
    nonce = await client.challenge();
  const credential = tokens.issue({
    sub: 'missing-profile',
    email: 'missing-profile@example.invalid',
    given_name: undefined,
    family_name: undefined,
    nonce,
  });
  const missing = await client.request('/auth/google/login', { credential });
  assert.equal(missing.status, 422);
  assert.equal(missing.data.type, 'GOOGLE_PROFILE_REQUIRED');
  assert.equal(await procedure('sp_auth_find', ['missing-profile@example.invalid']), null);
  const signed = await client.request('/auth/google/login', {
    credential,
    firstName: 'María',
    lastName: 'O’Connor',
  });
  assert.equal(signed.status, 200);
  assert.equal(signed.data.user.last_name, 'O’Connor');
});

test('HTTP: nonce ligado al navegador, propósito, consumo único, origen permitido y campos controlados', async (t) => {
  const browser = await start(t),
    client = browser(),
    foreign = browser(),
    nonce = await client.challenge();
  const credential = tokens.issue({ sub: 'csrf-test', email: 'csrf@example.invalid', nonce });
  assert.equal((await foreign.request('/auth/google/login', { credential })).status, 400);
  const cookie = client.cookies.get('eifm_google');
  assert.equal(
    (await client.request('/auth/google/login', { credential, role: 'superadmin' })).status,
    422,
  );
  assert.equal(
    (await client.request('/auth/google/login', { credential }, 'https://attacker.invalid')).status,
    403,
  );
  assert.equal((await client.request('/auth/google/login', { credential })).status, 200);
  foreign.cookies.set('eifm_google', cookie);
  const replay = await foreign.request('/auth/google/login', { credential });
  assert.equal(replay.data.type, 'GOOGLE_CHALLENGE_INVALID');
  assert.equal((await browser().request('/auth/google/link', { credential })).status, 401);
});

test('HTTP: las tres operaciones Google comparten 60 solicitudes por minuto y devuelven la espera correcta', async (t) => {
  const browser = await start(t),
    client = browser(),
    nonce = await client.challenge();
  const credential = tokens.issue({ aud: 'attacker-client', nonce });
  for (let index = 0; index < 20; index++) {
    const result = await client.request('/auth/google/login', { credential });
    assert.equal(result.status, 400);
    assert.equal(JSON.stringify(result.data).includes(credential), false);
  }
  for (let index = 0; index < 19; index++)
    assert.equal((await client.request('/auth/google/link', { credential })).status, 401);
  for (let index = 0; index < 20; index++) assert.equal(await client.challenge(), nonce);
  const limited = await client.request('/auth/google/challenge', { purpose: 'login' });
  assert.equal(limited.status, 429);
  assert.equal(limited.data.type, 'GOOGLE_RATE_LIMITED');
  assert.ok(Number(limited.headers.get('retry-after')) >= 1);
  assert.ok(Number(limited.headers.get('retry-after')) <= 60);
  assert.ok(!limited.data.message.includes('15 minutos'));
  assert.equal((await client.request('/auth/google/config')).status, 200);
  await admin.execute(
    'UPDATE request_limits SET window_start = UTC_TIMESTAMP() - INTERVAL 61 SECOND WHERE scope_hash = ?',
    [hash('google-post:127.0.0.1')],
  );
  assert.equal(await client.challenge(), nonce);
});

test('Vincular y entrar más de cinco veces funciona aunque los tres contadores anteriores estén bloqueados', async (t) => {
  const email = 'legacy-google-limit@example.invalid',
    id = await createUser(email);
  for (const action of ['google-challenge', 'google-login', 'google-link'])
    await admin.execute(
      'INSERT INTO request_limits(scope_hash, hits, window_start) VALUES(?, 99, UTC_TIMESTAMP())',
      [hash(`${action}:127.0.0.1`)],
    );
  const browser = await start(t),
    owner = browser();
  assert.equal((await owner.request('/auth/login', { email, password })).status, 200);
  let nonce;
  for (let index = 0; index < 8; index++) nonce = await owner.challenge('link', password);
  const linked = await owner.request('/auth/google/link', {
    credential: tokens.issue({ sub: 'legacy-limit-identity', email, nonce }),
  });
  assert.equal(linked.status, 200);
  assert.equal((await procedure('sp_google_status', [id])).linked, 1);
  for (let index = 0; index < 7; index++) {
    const signed = await browser().google({ sub: 'legacy-limit-identity', email });
    assert.equal(signed.status, 200);
    assert.equal(signed.data.user.id, id);
  }
  const [[failures]] = await admin.execute(
    'SELECT COUNT(*) AS total FROM auth_failures WHERE scope_hash = ?',
    [hash(`account:${email}`)],
  );
  assert.equal(failures.total, 0);
  const [legacy] = await admin.execute(
    'SELECT hits FROM request_limits WHERE scope_hash IN (?, ?, ?)',
    ['google-challenge', 'google-login', 'google-link'].map((action) =>
      hash(`${action}:127.0.0.1`),
    ),
  );
  assert.ok(legacy.every((row) => row.hits === 99));
});

test('La vinculación sigue bloqueada después de cinco contraseñas incorrectas aunque no se alcance el límite técnico', async (t) => {
  const email = 'google-password-protection@example.invalid';
  await createUser(email);
  const browser = await start(t),
    owner = browser();
  assert.equal((await owner.request('/auth/login', { email, password })).status, 200);
  for (let index = 0; index < 5; index++) {
    const response = await owner.request('/auth/google/challenge', {
      purpose: 'link',
      password: 'contraseña incorrecta',
    });
    assert.equal(response.status, 400);
    assert.equal(response.data.type, 'INVALID_CREDENTIALS');
  }
  const blocked = await owner.request('/auth/google/challenge', { purpose: 'link', password });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.data.type, 'RATE_LIMITED');
  assert.match(blocked.data.message, /15 minutos/);
  const [[traffic]] = await admin.execute('SELECT hits FROM request_limits WHERE scope_hash = ?', [
    hash('google-post:127.0.0.1'),
  ]);
  assert.equal(traffic.hits, 6);
});

test('El procedimiento técnico admite exactamente 60 solicitudes concurrentes, aísla IP y renueva la ventana', async () => {
  const scope = hash('google-post:concurrent-ip');
  const results = [];
  for (let batch = 0; batch < 2; batch++)
    results.push(
      ...(await Promise.all(
        Array.from({ length: 40 }, () => procedure('sp_google_request_limit', [scope])),
      )),
    );
  assert.equal(results.filter((row) => row.allowed).length, 60);
  assert.equal(results.filter((row) => !row.allowed).length, 20);
  assert.ok(
    results
      .filter((row) => !row.allowed)
      .every((row) => row.retry_after >= 1 && row.retry_after <= 60),
  );
  const [[stored]] = await admin.execute('SELECT hits FROM request_limits WHERE scope_hash = ?', [
    scope,
  ]);
  assert.equal(stored.hits, 61);
  assert.equal(
    (await procedure('sp_google_request_limit', [hash('google-post:different-ip')])).allowed,
    1,
  );
  await admin.execute(
    'UPDATE request_limits SET window_start = UTC_TIMESTAMP() - INTERVAL 61 SECOND WHERE scope_hash = ?',
    [scope],
  );
  assert.deepEqual(await procedure('sp_google_request_limit', [scope]), {
    allowed: 1,
    retry_after: 0,
  });
  await assert.rejects(
    () => procedure('sp_google_request_limit', ["' OR 1=1 --"]),
    (error) => error.sqlMessage === 'VALIDATION',
  );
  assert.equal((await procedure('sp_health', [])).healthy, 1);
});

test('Procedimientos: vencimiento, propósito, inyección SQL y reutilización del desafío', async () => {
  const nonce = newToken(),
    browser = newToken();
  await procedure('sp_google_challenge_start', [
    hash(nonce),
    hash(browser),
    'login',
    null,
    null,
    null,
  ]);
  assert.equal(await procedure('sp_google_challenge_get', [hash(nonce), hash(newToken())]), null);
  await assert.rejects(
    () =>
      procedure('sp_google_signin', [
        hash(nonce),
        hash(browser),
        "'; DROP TABLE users; --",
        'sql@example.invalid',
        'José',
        'Pérez',
        hash(newToken()),
      ]),
    (error) => error.sqlMessage === 'VALIDATION',
  );
  assert.equal(
    (await procedure('sp_google_account_state', ["' OR 1=1 --", "' OR 1=1 --"])).linked,
    0,
  );
  await admin.execute(
    'UPDATE google_challenges SET expires_at = UTC_TIMESTAMP() - INTERVAL 1 SECOND WHERE nonce_hash = ?',
    [hash(nonce)],
  );
  await assert.rejects(
    () =>
      procedure('sp_google_signin', [
        hash(nonce),
        hash(browser),
        'expired-test',
        'expired@example.invalid',
        'José',
        'Pérez',
        hash(newToken()),
      ]),
    (error) => error.sqlMessage === 'GOOGLE_CHALLENGE_INVALID',
  );
  await assert.rejects(
    () =>
      procedure('sp_google_link', [
        hash(nonce),
        hash(browser),
        1,
        hash(newToken()),
        'expired-test',
        'expired@example.invalid',
      ]),
    (error) => error.sqlMessage === 'GOOGLE_CHALLENGE_INVALID',
  );
  assert.equal((await procedure('sp_health', [])).healthy, 1);
});

test('Procedimientos: dos accesos simultáneos a la misma identidad crean una sola cuenta y un desafío solo se consume una vez', async () => {
  const attempts = await Promise.all(
    [1, 2].map(async () => {
      const nonce = newToken(),
        browser = newToken();
      await procedure('sp_google_challenge_start', [
        hash(nonce),
        hash(browser),
        'login',
        null,
        null,
        null,
      ]);
      return [
        hash(nonce),
        hash(browser),
        'concurrent-identity',
        'concurrent-google@example.invalid',
        'María',
        'Pérez',
        hash(newToken()),
      ];
    }),
  );
  const results = await Promise.all(
    attempts.map((params) => procedure('sp_google_signin', params)),
  );
  assert.equal(results[0].id, results[1].id);
  const [[count]] = await admin.execute('SELECT COUNT(*) AS total FROM users WHERE email = ?', [
    'concurrent-google@example.invalid',
  ]);
  assert.equal(count.total, 1);
  const nonce = newToken(),
    browser = newToken();
  await procedure('sp_google_challenge_start', [
    hash(nonce),
    hash(browser),
    'login',
    null,
    null,
    null,
  ]);
  const params = [
    hash(nonce),
    hash(browser),
    'concurrent-identity',
    'concurrent-google@example.invalid',
    null,
    null,
    hash(newToken()),
  ];
  const replay = await Promise.allSettled([
    procedure('sp_google_signin', params),
    procedure('sp_google_signin', [...params.slice(0, 6), hash(newToken())]),
  ]);
  assert.equal(replay.filter((item) => item.status === 'fulfilled').length, 1);
  assert.equal(
    replay.find((item) => item.status === 'rejected').reason.sqlMessage,
    'GOOGLE_CHALLENGE_INVALID',
  );
});

test('HTTP: una cuenta desactivada tampoco accede con Google', async (t) => {
  const user = await procedure('sp_auth_find', ['google@example.invalid']);
  await admin.execute('UPDATE users SET active = FALSE WHERE id = ?', [user.id]);
  const browser = await start(t);
  const result = await browser().google();
  assert.equal(result.status, 401);
  await admin.execute('UPDATE users SET active = TRUE WHERE id = ?', [user.id]);
});

test('La vinculación se cancela si se revoca la sesión o cambia la contraseña después de confirmarla', async (t) => {
  const email = 'revoked-link@example.invalid',
    id = await createUser(email);
  const browser = await start(t),
    client = browser();
  await client.request('/auth/login', { email, password });
  const session = client.cookies.get('eifm_session'),
    nonce = await client.challenge('link', password);
  const binding = client.cookies.get('eifm_google');
  const reset = newToken();
  await procedure('sp_auth_reset_start', [email, hash(reset)]);
  await procedure('sp_auth_reset_finish', [
    hash(reset),
    await bcrypt.hash('Contraseña de reemplazo 456', 12),
  ]);
  await assert.rejects(
    () =>
      procedure('sp_google_link', [
        hash(nonce),
        hash(binding),
        id,
        hash(session),
        'revoked-subject',
        email,
      ]),
    (error) => error.sqlMessage === 'UNAUTHORIZED',
  );
  assert.equal((await procedure('sp_google_status', [id])).linked, 0);
});

test('Una cuenta creada con Google puede establecer contraseña mediante el correo local y conservar ambos accesos', async (t) => {
  const browser = await start(t),
    client = browser(),
    email = 'set-password@example.invalid';
  const signed = await client.google({ sub: 'set-password-subject', email });
  assert.equal(signed.status, 200);
  const files = new Set(await readdir(config.mailDirectory).catch(() => []));
  let created = [];
  try {
    assert.equal((await browser().request('/auth/forgot-password', { email })).status, 200);
    created = (await readdir(config.mailDirectory)).filter(
      (file) => file.endsWith('.eml') && !files.has(file),
    );
    assert.equal(created.length, 1);
    const raw = (await readFile(path.join(config.mailDirectory, created[0]), 'utf8')).replace(
      /=\r?\n/g,
      '',
    );
    const token = raw.match(/restablecer-contrasena#([a-f0-9]{64})/)[1];
    const updated = 'Contraseña personal nueva 456';
    assert.equal(
      (
        await browser().request('/auth/reset-password', {
          token,
          password: updated,
          confirmPassword: updated,
        })
      ).status,
      200,
    );
    assert.equal((await client.request('/auth/me')).data.user, null);
    assert.equal(
      (await browser().request('/auth/login', { email, password: updated })).status,
      200,
    );
    assert.equal((await browser().google({ sub: 'set-password-subject', email })).status, 200);
  } finally {
    for (const file of created) await unlink(path.join(config.mailDirectory, file));
  }
});
