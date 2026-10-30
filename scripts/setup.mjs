import { readFile, writeFile, copyFile, mkdir } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
for (const app of ['api', 'web']) {
  const file = path.join(root, 'apps', app, '.env');
  try {
    await copyFile(`${file}.example`, file, 1);
    if (app === 'api') {
      const content = await readFile(file, 'utf8');
      await writeFile(
        file,
        content.replace(/^DB_PASSWORD=$/m, `DB_PASSWORD=${randomBytes(24).toString('hex')}`),
        { mode: 0o600 },
      );
    }
    console.log(`Creado apps/${app}/.env. Completa los datos de tu instancia local.`);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    console.log(`apps/${app}/.env ya existe; se conserva su contenido.`);
  }
}
await mkdir(path.join(root, '.local', 'mail'), { recursive: true });
