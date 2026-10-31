import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { ServiceBroker } from 'moleculer';
import { config } from '../../src/config.js';
import mailer from '../../src/services/mailer.service.js';
import { newToken, hash } from '../../src/lib/security.js';

test('La recuperación genera un correo local con enlace, vigencia y texto Unicode, sin SMTP', async () => {
  const previous = process.env.MAIL_TRANSPORT;
  process.env.MAIL_TRANSPORT = 'file';
  const token = newToken(),
    suffix = `-${hash(token).slice(0, 12)}.eml`;
  const broker = new ServiceBroker({ logger: false });
  broker.createService(mailer);
  try {
    await broker.start();
    await broker.call('mailer.passwordReset', {
      email: 'prueba@example.invalid',
      firstName: 'María',
      token,
    });
    const file = (await readdir(config.mailDirectory)).find((file) => file.endsWith(suffix));
    assert.ok(file);
    const raw = await readFile(path.join(config.mailDirectory, file), 'utf8');
    const unfolded = raw.replace(/=\r?\n/g, '');
    assert.match(unfolded, new RegExp(`/restablecer-contrasena#${token}`));
    assert.match(unfolded, /20 minutos/);
    assert.match(unfolded, /Content-Type: text\/plain; charset=utf-8/i);
    assert.match(unfolded, /Content-Type: text\/html; charset=utf-8/i);
  } finally {
    await broker.stop();
    if (previous === undefined) delete process.env.MAIL_TRANSPORT;
    else process.env.MAIL_TRANSPORT = previous;
    for (const file of await readdir(config.mailDirectory).catch(() => []))
      if (file.endsWith(suffix)) await unlink(path.join(config.mailDirectory, file));
  }
});
