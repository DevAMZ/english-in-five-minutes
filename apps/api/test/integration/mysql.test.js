import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';
import bcrypt from 'bcrypt';
import { config, projectRoot } from '../../src/config.js';
import { executeProcedure, first } from '../../src/repositories/procedures.js';
import { sqlStatements } from '../../src/lib/sql-script.js';
import { hash, newToken } from '../../src/lib/security.js';
import { createBroker } from '../../src/broker.js';
import { createDatabasePool } from '../../src/repositories/pool.js';
import { createResendClient } from '../../src/lib/resend.js';
import { startSmtpServer, decodeQuotedPrintable } from '../support/smtp-server.js';
import { testAccount } from '../support/mysql-account.js';

// Nunca usa DB_NAME para crear o borrar una base. Cada ejecución crea un nombre propio.
const suffix = randomBytes(6).toString('hex'),
  database = `eifm_test_${suffix}`,
  username = `eifm_test_${suffix}`;
const runtimePassword = randomBytes(24).toString('hex');
let admin, runtime, userId, userHash, superadminId;
const runtimeConfig = { ...config.db, database, user: username, password: runtimePassword };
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
  for (const file of (await readdir(directory)).filter((file) => file.endsWith('.sql')).sort()) {
    for (const statement of sqlStatements(await readFile(path.join(directory, file), 'utf8')))
      await admin.query(statement);
  }
  const account = testAccount(username);
  await admin.query(`CREATE USER ${account} IDENTIFIED BY ${mysql.escape(runtimePassword)}`);
  await admin.query(`GRANT EXECUTE ON ${mysql.escapeId(database)}.* TO ${account}`);
  runtime = await mysql.createConnection({
    ...config.db,
    database,
    user: username,
    password: runtimePassword,
  });
  await runtime.execute('CALL sp_connection_configure()');
  userHash = await bcrypt.hash('Contraseña de prueba 123', 12);
  userId = first(
    await executeProcedure(runtime, 'sp_auth_signup', [
      'María',
      'Pérez',
      'maria@example.com',
      null,
      userHash,
    ]),
  ).id;
  superadminId = first(
    await executeProcedure(runtime, 'sp_auth_signup', [
      'Administrador',
      'Pruebas',
      'admin@example.invalid',
      null,
      userHash,
    ]),
  ).id;
  // Preparación exclusiva de la base temporal con la cuenta administrativa.
  await admin.execute("UPDATE users SET role = 'superadmin' WHERE id = ?", [superadminId]);
});
after(async () => {
  await runtime?.end();
  if (admin) {
    // Solo elimina recursos de prueba cuyos nombres fueron generados en este proceso.
    if (!/^eifm_test_[a-f0-9]{12}$/.test(database) || !/^eifm_test_[a-f0-9]{12}$/.test(username))
      throw new Error('Nombre de prueba inesperado.');
    await admin.query(`DROP DATABASE IF EXISTS ${mysql.escapeId(database)}`);
    await admin.query(`DROP USER IF EXISTS ${testAccount(username)}`);
    await admin.end();
  }
});
test('El usuario de ejecución puede llamar procedimientos pero no consultar tablas', async () => {
  assert.equal(first(await executeProcedure(runtime, 'sp_health')).healthy, 1);
  await assert.rejects(
    () => runtime.execute('SELECT * FROM users'),
    (error) => error.code === 'ER_TABLEACCESS_DENIED_ERROR',
  );
});
test('Los intentos de inyección no autentican otra cuenta ni alteran tablas', async () => {
  for (const payload of [
    "' OR 1=1 --",
    "maria@example.com' --",
    "'; DROP TABLE users; --",
    "' UNION SELECT password_hash FROM users --",
    "' OR SLEEP(2) --",
  ]) {
    assert.equal(first(await executeProcedure(runtime, 'sp_auth_find', [payload])), null);
    const sets = await executeProcedure(runtime, 'sp_courses_list', [true, null, payload, 1, 20]);
    assert.equal(sets[0].length, 0);
  }
  assert.equal(
    first(await executeProcedure(runtime, 'sp_auth_find', ['maria@example.com'])).first_name,
    'María',
  );
});
test('Los valores Unicode se conservan y las contraseñas están hasheadas', async () => {
  const user = first(await executeProcedure(runtime, 'sp_auth_find', ['maria@example.com']));
  assert.equal(user.last_name, 'Pérez');
  assert.notEqual(user.password_hash, 'Contraseña de prueba 123');
  assert.equal(await bcrypt.compare('Contraseña de prueba 123', user.password_hash), true);
});
test('Un alumno no puede listar usuarios aunque invoque el procedimiento directamente', async () => {
  await assert.rejects(
    () => executeProcedure(runtime, 'sp_users_list', [userId, '', 1, 20]),
    (error) => error.sqlMessage === 'FORBIDDEN',
  );
});
test('La recuperación invalida sesiones y el token solo puede usarse una vez', async () => {
  const session = newToken(),
    token = newToken();
  await executeProcedure(runtime, 'sp_auth_session_create', [userId, hash(session), userHash]);
  assert.equal(
    first(await executeProcedure(runtime, 'sp_auth_session_get', [hash(session)])).id,
    userId,
  );
  await executeProcedure(runtime, 'sp_auth_reset_start', ['maria@example.com', hash(token)]);
  const updated = await bcrypt.hash('Una contraseña nueva 456', 12);
  await executeProcedure(runtime, 'sp_auth_reset_finish', [hash(token), updated]);
  assert.equal(
    first(await executeProcedure(runtime, 'sp_auth_session_get', [hash(session)])),
    null,
  );
  await assert.rejects(
    () => executeProcedure(runtime, 'sp_auth_reset_finish', [hash(token), updated]),
    (error) => error.sqlMessage === 'RESET_INVALID',
  );
  await assert.rejects(
    () => executeProcedure(runtime, 'sp_auth_session_create', [userId, hash(newToken()), userHash]),
    (error) => error.sqlMessage === 'UNAUTHORIZED',
  );
});

test('Los cursos se crean, publican y actualizan preservando SQL como texto y los emojis', async () => {
  const title = "Inglés práctico '; DROP TABLE users; --";
  const id = first(
    await executeProcedure(runtime, 'sp_course_save', [
      superadminId,
      null,
      'ingles-practico',
      title,
      'Conversación y confianza ✨',
      'Aprende inglés con María y José. 🚀',
      '1299.99',
      'beginner',
      'published',
    ]),
  ).id;
  const course = first(await executeProcedure(runtime, 'sp_course_get', ['ingles-practico']));
  assert.equal(course.id, id);
  assert.equal(course.title, title);
  assert.equal(course.summary, 'Conversación y confianza ✨');
  assert.equal(course.price, '1299.99');
  const found = await executeProcedure(runtime, 'sp_courses_list', [true, null, title, 1, 20]);
  assert.equal(found[0].length, 1);
  assert.equal(Number(found[1][0].total), 1);
  await executeProcedure(runtime, 'sp_course_save', [
    superadminId,
    id,
    'ingles-practico',
    title,
    'Conversación y confianza ✨',
    'Aprende inglés con María y José. 🚀',
    '1399.50',
    'beginner',
    'inactive',
  ]);
  assert.equal(first(await executeProcedure(runtime, 'sp_course_get', ['ingles-practico'])), null);
  assert.ok(first(await executeProcedure(runtime, 'sp_auth_find', ['maria@example.com'])));
});

test('MySQL rechaza cursos publicados inválidos y precios no positivos', async () => {
  for (const price of ['0.00', '-1.00', null]) {
    await assert.rejects(
      () =>
        executeProcedure(runtime, 'sp_course_save', [
          superadminId,
          null,
          `invalido-${String(price).replace(/[^a-z0-9]/g, '')}`,
          'Curso inválido',
          'Descripción corta',
          'Descripción completa',
          price,
          'beginner',
          'published',
        ]),
      (error) => error.sqlMessage === 'VALIDATION',
    );
  }
});

test('Usuarios, cursos y bitácora respetan paginación y permisos en MySQL', async () => {
  const users = await executeProcedure(runtime, 'sp_users_list', [superadminId, '', 1, 1]);
  assert.equal(users[0].length, 1);
  assert.ok(Number(users[1][0].total) >= 2);
  assert.equal(
    (await executeProcedure(runtime, 'sp_users_list', [superadminId, "' OR 1=1 --", 1, 20]))[0]
      .length,
    0,
  );
  for (const [name, args] of [
    ['sp_users_list', [superadminId, '', 1, 50000]],
    ['sp_courses_list', [true, null, '', -1, 20]],
    ['sp_audit_list', [superadminId, 1, 50000]],
  ])
    await assert.rejects(
      () => executeProcedure(runtime, name, args),
      (error) => error.sqlMessage === 'VALIDATION',
    );
  const audit = await executeProcedure(runtime, 'sp_audit_list', [superadminId, 1, 20]);
  assert.ok(audit[0].some((row) => row.action === 'course.saved'));
  assert.ok(audit[0].some((row) => row.action === 'password.reset'));
  const dashboard = first(await executeProcedure(runtime, 'sp_dashboard', [superadminId]));
  assert.ok(Number(dashboard.students) >= 1);
  await assert.rejects(
    () => executeProcedure(runtime, 'sp_dashboard', [userId]),
    (error) => error.sqlMessage === 'FORBIDDEN',
  );
});

test('El último superadministrador no puede desactivarse ni perder su rol', async () => {
  for (const [role, active] of [
    ['student', true],
    ['superadmin', false],
  ]) {
    await assert.rejects(
      () => executeProcedure(runtime, 'sp_user_access', [superadminId, superadminId, role, active]),
      (error) => error.sqlMessage === 'LAST_SUPERADMIN',
    );
  }
  assert.equal(
    first(await executeProcedure(runtime, 'sp_auth_find', ['admin@example.invalid'])).active,
    1,
  );
});

test('La modificación de acceso revoca las sesiones y conserva el perfil con acentos', async () => {
  const id = first(
    await executeProcedure(runtime, 'sp_auth_signup', [
      'Andrés',
      'Pérez',
      'acceso@example.invalid',
      null,
      userHash,
    ]),
  ).id;
  const token = newToken();
  await executeProcedure(runtime, 'sp_auth_session_create', [id, hash(token), userHash]);
  const profile = first(
    await executeProcedure(runtime, 'sp_user_profile', [id, 'Ángel', 'Muñoz', '+52 55 1234 5678']),
  );
  assert.equal(profile.first_name, 'Ángel');
  await executeProcedure(runtime, 'sp_user_access', [superadminId, id, 'admin', true]);
  assert.equal(first(await executeProcedure(runtime, 'sp_auth_session_get', [hash(token)])), null);
  assert.equal(
    first(await executeProcedure(runtime, 'sp_auth_find', ['acceso@example.invalid'])).role,
    'admin',
  );
  await executeProcedure(runtime, 'sp_auth_session_create', [id, hash(newToken()), userHash]);
  await executeProcedure(runtime, 'sp_user_access', [superadminId, id, 'admin', false]);
  await assert.rejects(
    () => executeProcedure(runtime, 'sp_auth_session_create', [id, hash(newToken()), userHash]),
    (error) => error.sqlMessage === 'UNAUTHORIZED',
  );
});

test('Los límites de intentos se guardan en MySQL y un nuevo enlace invalida el anterior', async () => {
  const account = hash('limits-account'),
    ip = hash('limits-ip');
  for (let i = 0; i < 5; i++) await executeProcedure(runtime, 'sp_auth_failure', [account, ip]);
  assert.equal(
    Number(first(await executeProcedure(runtime, 'sp_auth_limits', [account, ip])).failures),
    5,
  );
  const scope = hash('request-scope');
  for (let i = 0; i < 5; i++)
    assert.equal(
      first(await executeProcedure(runtime, 'sp_request_limit', [scope, 5, 900])).allowed,
      1,
    );
  assert.equal(
    first(await executeProcedure(runtime, 'sp_request_limit', [scope, 5, 900])).allowed,
    0,
  );
  const oldToken = newToken(),
    currentToken = newToken();
  await executeProcedure(runtime, 'sp_auth_reset_start', ['maria@example.com', hash(oldToken)]);
  await executeProcedure(runtime, 'sp_auth_reset_start', ['maria@example.com', hash(currentToken)]);
  await assert.rejects(
    () => executeProcedure(runtime, 'sp_auth_reset_finish', [hash(oldToken), userHash]),
    (error) => error.sqlMessage === 'RESET_INVALID',
  );
  await executeProcedure(runtime, 'sp_auth_reset_finish', [hash(currentToken), userHash]);
});

test('Dos conexiones simultáneas no pueden consumir el mismo enlace de recuperación', async () => {
  const token = newToken();
  await executeProcedure(runtime, 'sp_auth_reset_start', ['maria@example.com', hash(token)]);
  const connections = await Promise.all([
    mysql.createConnection(runtimeConfig),
    mysql.createConnection(runtimeConfig),
  ]);
  try {
    const results = await Promise.allSettled(
      connections.map((connection) =>
        executeProcedure(connection, 'sp_auth_reset_finish', [hash(token), userHash]),
      ),
    );
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(results.filter((result) => result.status === 'rejected').length, 1);
    assert.equal(
      results.find((result) => result.status === 'rejected').reason.sqlMessage,
      'RESET_INVALID',
    );
  } finally {
    await Promise.all(connections.map((connection) => connection.end()));
  }
});

test('HTTP y MySQL: registro, login, perfil, logout y recuperación completa', async () => {
  const previousTransport = process.env.MAIL_TRANSPORT;
  process.env.MAIL_TRANSPORT = 'file';
  const broker = createBroker({ logger: false });
  const dbService = broker.getLocalService('db');
  await dbService.pool.end();
  dbService.pool = createDatabasePool(runtimeConfig);
  broker.getLocalService('gateway').settings.port = 0;
  const email = `http-${suffix}@example.invalid`,
    password = 'Contraseña HTTP segura 123';
  const ownedFiles = new Set();
  try {
    await broker.start();
    const base = `http://127.0.0.1:${broker.getLocalService('gateway').server.address().port}/api`;
    async function request(route, { method = 'GET', body, cookie } = {}) {
      const response = await fetch(`${base}${route}`, {
        method,
        headers: {
          Origin: config.origin,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(cookie ? { Cookie: cookie } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return {
        status: response.status,
        data: await response.json(),
        cookie: response.headers.get('set-cookie')?.split(';')[0],
      };
    }
    assert.equal((await request('/health')).status, 200);
    assert.equal(
      (
        await request('/auth/signup', {
          method: 'POST',
          body: {
            firstName: 'María',
            lastName: 'García',
            email,
            password,
            confirmPassword: password,
          },
        })
      ).status,
      201,
    );
    const signedIn = await request('/auth/login', { method: 'POST', body: { email, password } });
    assert.equal(signedIn.status, 200);
    assert.ok(signedIn.cookie);
    assert.equal(signedIn.data.user.role, 'student');
    assert.equal(Object.hasOwn(signedIn.data.user, 'password_hash'), false);
    assert.equal((await request('/auth/me', { cookie: signedIn.cookie })).data.user.email, email);
    assert.equal((await request('/admin/users', { cookie: signedIn.cookie })).status, 403);
    assert.equal(
      (
        await request('/profile', {
          method: 'PATCH',
          cookie: signedIn.cookie,
          body: { firstName: 'José', lastName: 'García', phone: '' },
        })
      ).data.user.first_name,
      'José',
    );
    assert.equal(
      (await request('/auth/logout', { method: 'POST', cookie: signedIn.cookie, body: {} })).status,
      200,
    );
    assert.equal((await request('/auth/me', { cookie: signedIn.cookie })).data.user, null);
    const active = await request('/auth/login', { method: 'POST', body: { email, password } });
    assert.equal(active.status, 200);
    assert.equal(
      (await request('/auth/forgot-password', { method: 'POST', body: { email } })).status,
      200,
    );
    let recoveryToken;
    for (const file of await readdir(config.mailDirectory)) {
      if (!file.endsWith('.eml')) continue;
      const source = await readFile(path.join(config.mailDirectory, file), 'utf8');
      if (!source.includes(`To: ${email}`)) continue;
      ownedFiles.add(file);
      recoveryToken = source
        .replace(/=\r?\n/g, '')
        .match(/restablecer-contrasena#([a-f0-9]{64})/)?.[1];
    }
    assert.ok(recoveryToken, 'La recuperación debe generar un correo local con un token.');
    const changed = 'Mi nueva contraseña HTTP 456';
    const resetBody = { token: recoveryToken, password: changed, confirmPassword: changed };
    assert.equal(
      (await request('/auth/reset-password', { method: 'POST', body: resetBody })).status,
      200,
    );
    assert.equal((await request('/auth/me', { cookie: active.cookie })).data.user, null);
    assert.equal(
      (await request('/auth/reset-password', { method: 'POST', body: resetBody })).status,
      400,
    );
    assert.equal(
      (await request('/auth/login', { method: 'POST', body: { email, password: changed } })).status,
      200,
    );
    assert.equal(
      (await request('/auth/login', { method: 'POST', body: { email, password } })).status,
      401,
    );
  } finally {
    await broker.stop();
    if (previousTransport === undefined) delete process.env.MAIL_TRANSPORT;
    else process.env.MAIL_TRANSPORT = previousTransport;
    for (const file of ownedFiles) await unlink(path.join(config.mailDirectory, file));
  }
});

for (const provider of ['resend', 'smtp'])
  test(`HTTP, MySQL y ${provider} simulado: recuperación completa, revocación de sesiones y errores privados`, async () => {
    // Cada proveedor tiene su propio escenario HTTP en la base temporal. Conserva los
    // límites reales del producto y evita sumar peticiones de escenarios anteriores.
    await admin.execute(
      'DELETE FROM request_limits WHERE scope_hash IN (?, ?, ?)',
      ['signup', 'forgot', 'reset'].map((action) => hash(`${action}:127.0.0.1`)),
    );
    const previous = Object.fromEntries(
      [
        'MAIL_TRANSPORT',
        'RESEND_API_KEY',
        'MAIL_FROM',
        'SMTP_HOST',
        'SMTP_PORT',
        'SMTP_SECURE',
        'SMTP_USER',
        'SMTP_PASSWORD',
      ].map((key) => [key, process.env[key]]),
    );
    const smtp = provider === 'smtp' ? await startSmtpServer() : null;
    process.env.MAIL_TRANSPORT = provider;
    process.env.RESEND_API_KEY = 're_integration_fake_key';
    process.env.MAIL_FROM = 'English in Five Minutes <hola@example.com>';
    if (smtp)
      Object.assign(process.env, {
        MAIL_FROM: '',
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: String(smtp.port),
        SMTP_SECURE: 'false',
        SMTP_USER: 'sender@example.invalid',
        SMTP_PASSWORD: 'test-password',
      });
    const broker = createBroker({ logger: false });
    const db = broker.getLocalService('db');
    await db.pool.end();
    db.pool = createDatabasePool(runtimeConfig);
    broker.getLocalService('gateway').settings.port = 0;
    const mail = broker.getLocalService('mailer');
    let payload,
      sends = 0,
      accepted = true;
    if (!smtp)
      mail.resend = createResendClient(mail.mail, {
        fetcher: async (url, options) => {
          sends++;
          assert.equal(url, 'https://api.resend.com/emails');
          assert.equal(options.headers.Authorization, 'Bearer re_integration_fake_key');
          payload = JSON.parse(options.body);
          const token = payload.text.match(/restablecer-contrasena#([a-f0-9]{64})/)?.[1];
          assert.ok(token);
          assert.equal(options.headers['Idempotency-Key'], `password-reset/${hash(token)}`);
          return {
            ok: accepted,
            status: accepted ? 200 : 403,
            headers: { get: () => null },
            json: async () =>
              accepted
                ? { id: 'resend-integration-message' }
                : {
                    name: 'validation_error',
                    message: `Privado ${token} ${process.env.RESEND_API_KEY}`,
                  },
          };
        },
        wait: async () => {},
      });
    try {
      await broker.start();
      const base = `http://127.0.0.1:${broker.getLocalService('gateway').server.address().port}/api`;
      const request = async (route, body, cookie) => {
        const response = await fetch(`${base}${route}`, {
          method: body ? 'POST' : 'GET',
          headers: {
            Origin: config.origin,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
            ...(cookie ? { Cookie: cookie } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        return {
          status: response.status,
          data: await response.json(),
          cookie: response.headers.get('set-cookie')?.split(';')[0],
        };
      };
      const email = `${provider}-${suffix}@example.invalid`,
        password = 'Contraseña de correo segura 123';
      await request('/auth/signup', {
        firstName: 'María José',
        lastName: 'Pérez',
        email,
        password,
        confirmPassword: password,
      });
      const login = await request('/auth/login', { email, password });
      assert.equal(login.status, 200);
      const forgot = await request('/auth/forgot-password', { email });
      assert.equal(forgot.status, 200);
      assert.equal(smtp ? smtp.attempts : sends, 1);
      if (smtp) {
        const message = smtp.messages[0];
        assert.equal(message.from, 'sender@example.invalid');
        assert.match(message.raw, /Content-Type: text\/plain; charset=utf-8/i);
        assert.match(message.raw, /Content-Type: text\/html; charset=utf-8/i);
        payload = { to: [message.to], text: decodeQuotedPrintable(message.raw) };
        assert.match(payload.text, /20 minutos/);
      }
      assert.deepEqual(payload.to, [email]);
      assert.match(payload.text, /María José/);
      const token = payload.text.match(/restablecer-contrasena#([a-f0-9]{64})/)[1];
      const [[stored]] = await admin.execute(
        'SELECT token_hash FROM password_resets WHERE token_hash = ?',
        [hash(token)],
      );
      assert.equal(stored.token_hash, hash(token));
      assert.notEqual(stored.token_hash, token);
      const changed = 'Contraseña nueva por correo 456';
      const reset = { token, password: changed, confirmPassword: changed };
      assert.equal((await request('/auth/reset-password', reset)).status, 200);
      assert.equal((await request('/auth/me', null, login.cookie)).data.user, null);
      assert.equal((await request('/auth/reset-password', reset)).status, 400);
      assert.equal((await request('/auth/login', { email, password: changed })).status, 200);
      const missing = await request('/auth/forgot-password', {
        email: `unknown-${provider}-${suffix}@example.invalid`,
      });
      assert.deepEqual(missing.data, forgot.data);
      assert.equal(smtp ? smtp.attempts : sends, 1);
      accepted = false;
      if (smtp) smtp.rejectMessages = true;
      const failed = await request('/auth/forgot-password', { email });
      assert.equal(failed.status, 200);
      assert.deepEqual(failed.data, forgot.data);
      assert.equal(smtp ? smtp.attempts : sends, 2);
      assert.ok(!JSON.stringify(failed.data).includes(process.env.RESEND_API_KEY));
      assert.ok(!JSON.stringify(failed.data).includes('Privado'));
      assert.ok(!JSON.stringify(failed.data).includes('test-password'));
    } finally {
      await broker.stop();
      await smtp?.close();
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
