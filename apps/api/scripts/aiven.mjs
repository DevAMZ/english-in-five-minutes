import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const command = process.argv[2];
if (!['probe', 'check', 'setup', 'seed', 'test'].includes(command)) {
  throw new Error('Utiliza probe, check, setup, seed o test.');
}
// La selección vive solo en este proceso; no modifica el entorno de la terminal.
process.env.API_ENV_FILE = fileURLToPath(new URL('../.env.aiven', import.meta.url));
const { config } = await import('../src/config.js');
if (
  !process.env.DB_HOST?.trim() ||
  !process.env.DB_PORT?.trim() ||
  !config.db.ssl?.ca ||
  !config.db.ssl?.verifyIdentity ||
  !process.env.DB_ADMIN_PASSWORD ||
  !config.db.password
) {
  throw new Error('Completa los datos de Aiven y su certificado CA en apps/api/.env.aiven.');
}
if (command === 'test') {
  const child = spawn(
    process.execPath,
    ['--test', '--test-concurrency=1', 'test/integration/*.test.js'],
    { cwd: fileURLToPath(new URL('../', import.meta.url)), env: process.env, stdio: 'inherit' },
  );
  child.on('error', () => {
    console.error('No se pudieron iniciar las pruebas de integración de Aiven.');
    process.exitCode = 1;
  });
  child.on('exit', (code) => {
    process.exitCode = code ?? 1;
  });
} else {
  await import('./database.mjs');
}
