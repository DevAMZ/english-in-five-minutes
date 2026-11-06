import { spawn } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

process.env.API_ENV_FILE = fileURLToPath(new URL('../.env', import.meta.url));
process.env.NODE_ENV = 'test';
process.env.HOST = '127.0.0.1';
process.env.WEB_ORIGIN = 'http://127.0.0.1:5173';
process.env.APP_URL = process.env.WEB_ORIGIN;
const { config } = await import('../src/config.js');
if (!['127.0.0.1', 'localhost', '::1'].includes(config.db.host))
  throw new Error('Estas pruebas requieren MySQL local. No se ejecutaron contra una base remota.');
const directory = fileURLToPath(new URL('../', import.meta.url));
if (process.argv.slice(2).some((value) => value !== '--all'))
  throw new Error('Utiliza test:payments:local o test:integration:local.');
const all = process.argv.includes('--all');
const files = all
  ? (await readdir(new URL('../test/integration/', import.meta.url)))
      .filter((name) => name.endsWith('.test.js'))
      .sort()
      .map((name) => `test/integration/${name}`)
  : ['test/integration/payments.test.js'];
console.log(
  'MySQL local, bases temporales y HTTP limitado a loopback. Sin Netlify ni Openpay externo.',
);
console.log(`Archivos de integración seleccionados: ${files.length}.`);
const child = spawn(
  process.execPath,
  ['--import', './test/support/local-fetch-only.js', '--test', '--test-concurrency=1', ...files],
  { cwd: directory, env: process.env, stdio: 'inherit' },
);
child.on('error', () => {
  console.error('No se pudieron iniciar las pruebas locales.');
  process.exitCode = 1;
});
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
