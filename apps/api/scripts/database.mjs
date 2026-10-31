import mysql from 'mysql2/promise';
import bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { config, projectRoot } from '../src/config.js';
import { validate, signupSchema } from '../src/validators/index.js';
import { sqlStatements } from '../src/lib/sql-script.js';

const command = process.argv[2];
const schema = config.db.database;
if (!/^[a-z][a-z0-9_]{0,62}$/.test(schema))
  throw new Error('DB_NAME debe contener solo letras minúsculas, números y guiones bajos.');

let connection;
try {
  if (command === 'probe') {
    connection = await mysql.createConnection({
      ...config.db,
      database: undefined,
      user: process.env.DB_ADMIN_USER || 'root',
      password: process.env.DB_ADMIN_PASSWORD || '',
    });
    const [[{ version }]] = await connection.query('SELECT VERSION() AS version');
    const [status] = await connection.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
    if (config.db.ssl && !status[0]?.Value)
      throw new Error('MySQL no confirmó una conexión cifrada.');
    console.log(
      `Conexión administrativa correcta. MySQL ${version}. TLS: ${status[0]?.Value ? 'activo' : 'inactivo'}. No se modificaron datos.`,
    );
  } else if (command === 'check') {
    connection = await mysql.createConnection(config.db);
    await connection.execute('CALL sp_health()');
    console.log(
      'Conexión correcta: el usuario de la aplicación puede ejecutar los procedimientos.',
    );
  } else if (command === 'setup' || command === 'seed') {
    connection = await mysql.createConnection({
      ...config.db,
      database: undefined,
      user: process.env.DB_ADMIN_USER || 'root',
      password: process.env.DB_ADMIN_PASSWORD || '',
    });
    const [[{ version }]] = await connection.query('SELECT VERSION() AS version');
    const [major, minor, patch] = version.split('.').map(Number);
    if (
      version.toLowerCase().includes('mariadb') ||
      major < 8 ||
      (major === 8 && minor === 0 && patch < 16)
    ) {
      throw new Error('Este proyecto requiere MySQL 8.0.16 o posterior.');
    }
    if (command === 'setup') {
      if (!config.db.password || config.db.user === (process.env.DB_ADMIN_USER || 'root'))
        throw new Error(
          'Configura una cuenta DB_USER distinta de la administrativa y una contraseña DB_PASSWORD.',
        );
      await connection.query(
        `CREATE DATABASE IF NOT EXISTS ${mysql.escapeId(schema)} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
      );
    }
    await connection.changeUser({ database: schema });
    await connection.query("SET time_zone = '+00:00'");
    if (command === 'setup') {
      await connection.query(
        'CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(150) PRIMARY KEY, checksum CHAR(64) NOT NULL, applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)',
      );
      const directory = path.join(projectRoot, 'database', 'migrations');
      for (const file of (await readdir(directory))
        .filter((name) => name.endsWith('.sql'))
        .sort()) {
        const sql = await readFile(path.join(directory, file), 'utf8');
        const checksum = createHash('sha256').update(sql).digest('hex');
        const [previous] = await connection.execute(
          'SELECT checksum FROM schema_migrations WHERE name = ?',
          [file],
        );
        if (previous.length) {
          if (previous[0].checksum !== checksum)
            throw new Error(
              `La migración ${file} fue modificada después de aplicarse. Crea una nueva migración.`,
            );
          console.log(`Ya aplicada: ${file}`);
          continue;
        }
        for (const statement of sqlStatements(sql)) await connection.query(statement);
        await connection.execute('INSERT INTO schema_migrations(name, checksum) VALUES(?, ?)', [
          file,
          checksum,
        ]);
        console.log(`Aplicada: ${file}`);
      }
      const account = `${mysql.escape(config.db.user)}@${mysql.escape(process.env.DB_ACCOUNT_HOST || 'localhost')}`;
      await connection.query(
        `CREATE USER IF NOT EXISTS ${account} IDENTIFIED BY ${mysql.escape(config.db.password)}`,
      );
      await connection.query(`GRANT EXECUTE ON ${mysql.escapeId(schema)}.* TO ${account}`);
      console.log(
        'Cuenta de aplicación preparada con permiso EXECUTE. Ejecuta npm run db:check para comprobarla.',
      );
    } else {
      const data = validate(signupSchema, {
        firstName: process.env.BOOTSTRAP_ADMIN_NAME || '',
        lastName: process.env.BOOTSTRAP_ADMIN_LAST_NAME || '',
        email: process.env.BOOTSTRAP_ADMIN_EMAIL || '',
        password: process.env.BOOTSTRAP_ADMIN_PASSWORD || '',
        confirmPassword: process.env.BOOTSTRAP_ADMIN_PASSWORD || '',
      });
      const passwordHash = await bcrypt.hash(data.password, 12);
      await connection.execute(
        'SET @admin_first = ?, @admin_last = ?, @admin_email = ?, @admin_hash = ?',
        [data.firstName, data.lastName, data.email, passwordHash],
      );
      await connection.beginTransaction();
      try {
        for (const statement of sqlStatements(
          await readFile(path.join(projectRoot, 'database', 'seeds', 'bootstrap.sql'), 'utf8'),
        ))
          await connection.query(statement);
        await connection.commit();
      } catch (error) {
        await connection.rollback();
        throw error;
      }
      console.log(
        'Superadministrador inicial y cursos de ejemplo preparados. No se modifican contraseñas de cuentas existentes.',
      );
    }
  } else throw new Error('Utiliza probe, check, setup o seed.');
} catch (error) {
  if (error.code === 'ECONNREFUSED')
    console.error(
      'MySQL no responde. Inicia el servidor y revisa DB_HOST y DB_PORT en apps/api/.env.',
    );
  else if (error.code === 'ER_ACCESS_DENIED_ERROR')
    console.error(
      'MySQL rechazó las credenciales. Revisa el usuario y la contraseña del comando que ejecutaste.',
    );
  else console.error('No se pudo completar la operación:', error.data?.fields || error.message);
  process.exitCode = 1;
} finally {
  if (connection) await connection.end();
}
