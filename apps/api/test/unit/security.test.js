import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { executeProcedure, procedures } from '../../src/repositories/procedures.js';
import {
  validate,
  signupSchema,
  loginSchema,
  pageSchema,
  courseSchema,
  password,
} from '../../src/validators/index.js';
import { hash, newToken, setSessionCookie, requireRole } from '../../src/lib/security.js';
import { sqlStatements } from '../../src/lib/sql-script.js';
import { projectRoot } from '../../src/config.js';

const signup = {
  firstName: 'María José',
  lastName: 'O’Connor-Pérez',
  email: '  Alumna@Example.com  ',
  password: 'Una contraseña segura 123',
  confirmPassword: 'Una contraseña segura 123',
};
test('Los nombres y las contraseñas conservan sus acentos; el correo se normaliza', () => {
  const parsed = validate(signupSchema, signup);
  assert.equal(parsed.firstName, 'María José');
  assert.equal(parsed.lastName, 'O’Connor-Pérez');
  assert.equal(parsed.email, 'alumna@example.com');
  assert.equal(parsed.password, signup.password);
});
test('El registro público rechaza la asignación de un rol privilegiado', () => {
  assert.throws(
    () => validate(signupSchema, { ...signup, role: 'superadmin' }),
    (error) => error.code === 422,
  );
});
test('Los mensajes de validación predeterminados también están en español', () => {
  assert.throws(
    () => validate(pageSchema, { limit: 50000 }),
    (error) => {
      assert.doesNotMatch(error.data.fields.limit, /too big|expected|invalid/i);
      return true;
    },
  );
});
test('La contraseña exige confirmación y longitud mínima', () => {
  assert.throws(() => validate(signupSchema, { ...signup, confirmPassword: 'No coincide' }));
  assert.equal(password.safeParse('corta').success, false);
});
test('El límite de bcrypt se comprueba en bytes, también con emojis', () => {
  assert.equal(password.safeParse('a'.repeat(72)).success, true);
  assert.equal(password.safeParse('a'.repeat(73)).success, false);
  assert.equal(password.safeParse('🔒'.repeat(19)).success, false);
  assert.equal(password.safeParse('Contraseña con acento 123').success, true);
});
test('Los parámetros de paginación rechazan SQL, decimales y consultas masivas', () => {
  for (const limit of ['1; DROP TABLE users', '1 OR 1=1', '50000', '-1', '0', '1.5']) {
    assert.throws(() => validate(pageSchema, { limit }), `Se aceptó ${limit}`);
  }
  assert.deepEqual(validate(pageSchema, {}), { search: '', page: 1, limit: 20 });
});
test('Un correo con una condición SQL no supera la validación del login', () => {
  assert.throws(() => validate(loginSchema, { email: "' OR 1=1 --", password: 'contraseña' }));
});
test('Las cadenas de búsqueda se envían como valores y nunca se incorporan al SQL', async () => {
  const injection = "'; DROP TABLE users; SELECT SLEEP(5); --";
  let invocation;
  const pool = {
    execute: async (sql, params) => {
      invocation = { sql, params };
      return [[[], { affectedRows: 0 }]];
    },
  };
  await executeProcedure(pool, 'sp_courses_list', [true, null, injection, 1, 20]);
  assert.equal(invocation.sql, 'CALL sp_courses_list(?, ?, ?, ?, ?)');
  assert.equal(invocation.params[2], injection);
  assert.equal(invocation.sql.includes(injection), false);
});
test('No se pueden inyectar nombres de procedimientos ni propiedades heredadas', async () => {
  let called = false;
  const pool = {
    execute() {
      called = true;
    },
  };
  for (const name of [
    'sp_health(); DROP TABLE users; --',
    '__proto__',
    'constructor',
    'sp_unknown',
  ]) {
    await assert.rejects(() => executeProcedure(pool, name, []), TypeError);
  }
  assert.equal(called, false);
});
test('Un número incorrecto de parámetros se rechaza antes de consultar MySQL', async () => {
  await assert.rejects(() => executeProcedure({}, 'sp_auth_find', []), TypeError);
});

test('Los procedimientos sin SELECT aceptan la confirmación de MySQL sin fallar', async () => {
  const pool = { execute: async () => [{ affectedRows: 1, warningStatus: 0 }, undefined] };
  assert.deepEqual(await executeProcedure(pool, 'sp_auth_session_delete', [hash(newToken())]), []);
});
test('Publicar exige contenido y un precio válido; se permiten borradores incompletos', () => {
  const course = {
    slug: 'mi-curso',
    title: '',
    summary: '',
    description: '',
    price: null,
    level: 'beginner',
    status: 'draft',
  };
  assert.doesNotThrow(() => validate(courseSchema, course));
  assert.throws(() => validate(courseSchema, { ...course, status: 'published' }));
  for (const price of ['0', '-1', '10.999', '1 OR 1=1', '1e4'])
    assert.throws(() => validate(courseSchema, { ...course, price }));
  assert.equal(validate(courseSchema, { ...course, price: '1299.99' }).price, '1299.99');
});
test('Las sesiones usan tokens aleatorios y una cookie HttpOnly, sin devolver el token al cliente JavaScript', () => {
  const token = newToken(),
    ctx = { meta: {} };
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.notEqual(token, newToken());
  assert.notEqual(hash(token), token);
  setSessionCookie(ctx, token);
  assert.match(ctx.meta.$responseHeaders['Set-Cookie'], /HttpOnly/);
  assert.match(ctx.meta.$responseHeaders['Set-Cookie'], /SameSite=Lax/);
});
test('Los permisos se comprueban en el backend', () => {
  assert.throws(
    () => requireRole({ meta: {} }),
    (error) => error.code === 401,
  );
  assert.throws(
    () => requireRole({ meta: { user: { role: 'student' } } }, ['superadmin']),
    (error) => error.code === 403,
  );
});
test('Todos los procedimientos permitidos existen y reciben la cantidad esperada de parámetros', async () => {
  const directory = path.join(projectRoot, 'database/migrations');
  const files = (await readdir(directory)).filter((file) => file.endsWith('.sql')).sort();
  const sql = (
    await Promise.all(files.map((file) => readFile(path.join(directory, file), 'utf8')))
  ).join('\n');
  const declared = {};
  for (const match of sql.matchAll(/CREATE PROCEDURE (\w+)\(([\s\S]*?)\)\s*SQL SECURITY/g)) {
    declared[match[1]] = [...match[2].matchAll(/\bIN\s+p_/g)].length;
  }
  for (const [name, arity] of Object.entries(procedures)) assert.equal(declared[name], arity, name);
  assert.equal(Object.keys(declared).length, Object.keys(procedures).length + 1);
  assert.doesNotMatch(sql, /\bPREPARE\b|\bEXECUTE IMMEDIATE\b/i);
});
test('Los servicios no contienen SELECT, INSERT, UPDATE ni DELETE en duro', async () => {
  const directory = path.join(projectRoot, 'apps/api/src/services');
  for (const file of await readdir(directory)) {
    const content = await readFile(path.join(directory, file), 'utf8');
    assert.doesNotMatch(
      content,
      /\b(SELECT\s+.+\s+FROM|INSERT\s+INTO|DELETE\s+FROM|UPDATE\s+\w+\s+SET)\b/i,
      file,
    );
  }
});
test('El esquema usa INT, utf8 y restricciones de precio; los scripts no tienen mojibake', async () => {
  const sql = await readFile(path.join(projectRoot, 'database/migrations/001_schema.sql'), 'utf8');
  assert.doesNotMatch(sql, /\bBIGINT\b/i);
  assert.match(sql, /DECIMAL\(10,2\)/);
  assert.match(sql, /CHECK \(price IS NULL OR price > 0\)/);
  assert.doesNotMatch(sql, /\uFFFD/);
  for (const file of await readdir(path.join(projectRoot, 'database/migrations'))) {
    const migration = await readFile(path.join(projectRoot, 'database/migrations', file), 'utf8');
    assert.doesNotMatch(migration, /\bBIGINT\b|\uFFFD/i, file);
  }
});
