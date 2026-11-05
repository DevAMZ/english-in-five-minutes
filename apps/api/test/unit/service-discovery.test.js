import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ServiceBroker } from 'moleculer';

// Resuelve la dependencia que realmente utiliza Moleculer, incluso si npm la anida.
const require = createRequire(import.meta.url);
const moleculerRequire = createRequire(require.resolve('moleculer'));
const { globSync } = moleculerRequire('glob');

async function serviceFolder(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'eifm-discovery-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(path.join(directory, 'nested'));
  await writeFile(
    path.join(directory, 'catalog.service.cjs'),
    "module.exports = { name: 'fixtureCatalog', actions: { ready: () => 'catalog' } };",
  );
  await writeFile(
    path.join(directory, 'nested', 'booking.service.cjs'),
    "module.exports = { name: 'fixtureBooking', actions: { ready: () => 'booking' } };",
  );
  await writeFile(path.join(directory, 'ignored.txt'), 'Este archivo no es un servicio.');
  return directory;
}

test('Moleculer descubre servicios anidados y ejecuta sus acciones con glob actualizado', async (t) => {
  const directory = await serviceFolder(t);
  const broker = new ServiceBroker({ logger: false, transporter: null });
  t.after(() => broker.stop());
  assert.equal(broker.loadServices(directory.replaceAll('\\', '/'), '**/*.service.cjs'), 2);
  await broker.start();
  assert.equal(await broker.call('fixtureCatalog.ready'), 'catalog');
  assert.equal(await broker.call('fixtureBooking.ready'), 'booking');
});

test('La búsqueda usada por el runner conserva cwd, rutas absolutas y máscaras', async (t) => {
  const directory = await serviceFolder(t);
  const files = globSync('**/*.service.cjs', { cwd: directory, absolute: true });
  assert.equal(files.length, 2);
  assert.ok(files.every((file) => path.isAbsolute(file)));
  assert.deepEqual(
    files.map((file) => path.relative(directory, file).replaceAll('\\', '/')).sort(),
    ['catalog.service.cjs', 'nested/booking.service.cjs'],
  );
});
