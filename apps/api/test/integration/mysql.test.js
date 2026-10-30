import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';
import bcrypt from 'bcrypt';
import { config, projectRoot } from '../../src/config.js';
import { executeProcedure, first } from '../../src/repositories/procedures.js';
import { sqlStatements } from '../../src/lib/sql-script.js';
import { hash, newToken } from '../../src/lib/security.js';

// Nunca usa DB_NAME para crear o borrar una base. Cada ejecución crea un nombre propio.
const suffix = randomBytes(6).toString('hex'),
  database = `eifm_test_${suffix}`,
  username = `eifm_test_${suffix}`;
const runtimePassword = randomBytes(24).toString('hex');
let admin, runtime, userId, userHash;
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
  const account = `${mysql.escape(username)}@'localhost'`;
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
});
after(async () => {
  await runtime?.end();
  if (admin) {
    // Solo elimina recursos de prueba cuyos nombres fueron generados en este proceso.
    if (!/^eifm_test_[a-f0-9]{12}$/.test(database) || !/^eifm_test_[a-f0-9]{12}$/.test(username))
      throw new Error('Nombre de prueba inesperado.');
    await admin.query(`DROP DATABASE IF EXISTS ${mysql.escapeId(database)}`);
    await admin.query(`DROP USER IF EXISTS ${mysql.escape(username)}@'localhost'`);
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
