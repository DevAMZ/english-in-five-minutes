// Entorno aislado para revisar el checkout con el proveedor sandbox real.
// No modifica la base de la aplicación ni cambia ninguna contraseña personal.
process.env.PORT = '3401';
process.env.WEB_ORIGIN = 'http://127.0.0.1:5174';
process.env.APP_URL = 'http://127.0.0.1:5174';
const { config, projectRoot } = await import('../src/config.js');
const { sandboxReady } = await import('../src/lib/openpay.js');
const { createBroker } = await import('../src/broker.js');
const { executeProcedure, first } = await import('../src/repositories/procedures.js');
const { createDatabasePool } = await import('../src/repositories/pool.js');
const { sqlStatements } = await import('../src/lib/sql-script.js');
const { readFile, readdir, mkdir, writeFile, rm } = await import('node:fs/promises');
const { randomBytes } = await import('node:crypto');
const { default: mysql } = await import('mysql2/promise');
const { default: bcrypt } = await import('bcrypt');
const { default: path } = await import('node:path');

if (config.production || !sandboxReady(config.openpay))
  throw new Error('La vista de prueba requiere las llaves de sandbox y NODE_ENV=development.');
const database = `eifm_test_${randomBytes(6).toString('hex')}`,
  username = database;
const runtimeConfig = {
  ...config.db,
  database,
  user: username,
  password: randomBytes(24).toString('hex'),
};
const directory = path.join(projectRoot, '.local');
const contextFile = path.join(directory, 'openpay-preview.json');
let admin,
  runtime,
  broker,
  closing = false;
async function cleanup() {
  if (closing) return;
  closing = true;
  await broker?.stop();
  await runtime?.end();
  if (admin) {
    if (!/^eifm_test_[a-f0-9]{12}$/.test(database)) throw new Error('Base temporal inesperada.');
    await admin.query(`DROP DATABASE IF EXISTS ${mysql.escapeId(database)}`);
    await admin.query(`DROP USER IF EXISTS ${mysql.escape(username)}@'localhost'`);
    await admin.end();
  }
  await rm(contextFile, { force: true });
}
try {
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
  for (const file of (await readdir(path.join(projectRoot, 'database/migrations')))
    .filter((name) => name.endsWith('.sql'))
    .sort())
    for (const statement of sqlStatements(
      await readFile(path.join(projectRoot, 'database/migrations', file), 'utf8'),
    ))
      await admin.query(statement);
  await admin.query(
    `CREATE USER ${mysql.escape(username)}@'localhost' IDENTIFIED BY ${mysql.escape(runtimeConfig.password)}`,
  );
  await admin.query(
    `GRANT EXECUTE ON ${mysql.escapeId(database)}.* TO ${mysql.escape(username)}@'localhost'`,
  );
  runtime = await mysql.createConnection(runtimeConfig);
  await runtime.execute('CALL sp_connection_configure()');
  const call = (name, params) => executeProcedure(runtime, name, params);
  const email = 'sandbox-preview@example.invalid',
    password = randomBytes(20).toString('hex');
  const passwordHash = await bcrypt.hash(password, 12);
  const user = first(
    await call('sp_auth_signup', ['María José', 'Pruebas', email, '4420000000', passwordHash]),
  ).id;
  await admin.execute("UPDATE users SET role = 'superadmin' WHERE id = ?", [user]);
  const course = first(
    await call('sp_course_save', [
      user,
      null,
      'english-sandbox',
      'Tu próxima entrevista en inglés ✨',
      'Sesión de prueba sandbox.',
      'Curso temporal para revisar el pago personalizado.',
      '1.00',
      'intermediate',
      'published',
    ]),
  ).id;
  const start =
    new Date(Date.now() + 86400000 * 10).toISOString().slice(0, 16).replace('T', ' ') + ':00';
  const end =
    new Date(Date.now() + 86400000 * 10 + 3600000).toISOString().slice(0, 16).replace('T', ' ') +
    ':00';
  const schedule = first(
    await call('sp_schedule_save', [user, null, course, start, end, 2, 'active']),
  ).id;
  const reservation = first(await call('sp_reservation_hold', [user, schedule])).id;
  await mkdir(directory, { recursive: true });
  await writeFile(
    contextFile,
    JSON.stringify({
      email,
      password,
      reservation,
      database,
      checkout: `http://127.0.0.1:5174/checkout/${reservation}`,
    }),
    { mode: 0o600 },
  );
  broker = createBroker({ logger: false });
  const db = broker.getLocalService('db');
  await db.pool.end();
  db.pool = createDatabasePool(runtimeConfig);
  await broker.start();
  process.on('SIGINT', () => cleanup().then(() => process.exit(0)));
  process.on('SIGTERM', () => cleanup().then(() => process.exit(0)));
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (input) => {
    if (input.trim() === 'stop') cleanup().then(() => process.exit(0));
  });
  console.log(
    'API temporal sandbox disponible en 127.0.0.1:3401. Contexto local preparado, sin mostrar credenciales.',
  );
} catch {
  await cleanup();
  console.error(
    'No se pudo preparar la vista temporal de sandbox. Revisa MySQL y la configuración local.',
  );
  process.exitCode = 1;
}
