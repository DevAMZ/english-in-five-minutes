import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import nodemailer from 'nodemailer';
import { mailSettings, assertMailReady } from '../../src/lib/mail-settings.js';
import { smtpOptions, sendSmtpMessage } from '../../src/lib/smtp.js';
import { startSmtpServer } from '../support/smtp-server.js';

const gmail = {
  MAIL_TRANSPORT: 'smtp',
  SMTP_HOST: 'smtp.gmail.com',
  SMTP_PORT: '465',
  SMTP_SECURE: 'true',
  SMTP_USER: 'cuenta@gmail.com',
  SMTP_PASSWORD: 'abcd efgh ijkl mnop',
};

test('Gmail usa la cuenta autenticada como remitente y acepta los espacios de la contraseña de aplicación', () => {
  const settings = mailSettings(gmail);
  assert.doesNotThrow(() => assertMailReady(settings, { production: true }));
  assert.equal(settings.from, 'English in Five Minutes <cuenta@gmail.com>');
  assert.equal(settings.smtp.password, 'abcdefghijklmnop');
  const options = smtpOptions(settings, { production: true });
  assert.equal(options.secure, true);
  assert.notEqual(options.tls?.rejectUnauthorized, false);
  const starttls = mailSettings({ ...gmail, SMTP_PORT: '587', SMTP_SECURE: 'false' });
  assert.doesNotThrow(() => assertMailReady(starttls, { production: true }));
  assert.equal(smtpOptions(starttls).requireTLS, true);
});

test('Una configuración incompleta o incoherente de Gmail falla antes de conectarse', () => {
  for (const override of [
    { SMTP_PASSWORD: '' },
    { SMTP_USER: '' },
    { SMTP_USER: 'cuenta' },
    { MAIL_FROM: 'Otra cuenta <otra@gmail.com>' },
    { SMTP_HOST: '' },
    { SMTP_PORT: 'NaN' },
    { SMTP_PORT: '0' },
    { SMTP_PORT: '65536' },
    { SMTP_PORT: '465', SMTP_SECURE: 'false' },
    { SMTP_PORT: '587', SMTP_SECURE: 'true' },
    { SMTP_SECURE: 'tru' },
  ])
    assert.throws(() => assertMailReady(mailSettings({ ...gmail, ...override })));
});

test('SMTP genérico conserva pruebas locales y exige TLS y credenciales en producción', () => {
  const env = {
    MAIL_TRANSPORT: 'smtp',
    MAIL_FROM: 'Academia <sender@example.invalid>',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: '1025',
  };
  assert.doesNotThrow(() => assertMailReady(mailSettings(env)));
  assert.throws(() => assertMailReady(mailSettings(env), { production: true }));
  const settings = mailSettings({
    ...env,
    SMTP_USER: 'sender',
    SMTP_PASSWORD: 'keep spaces # intact',
  });
  assert.doesNotThrow(() => assertMailReady(settings, { production: true }));
  assert.equal(settings.smtp.password, 'keep spaces # intact');
  assert.equal(smtpOptions(settings, { production: true }).requireTLS, true);
});

test('SMTP no reenvía tras un timeout ni expone respuestas, credenciales o destinatarios', async () => {
  for (const code of ['EAUTH', 'ETIMEDOUT', 'ECONNECTION', 'EDNS', 'ESOCKET', 'EENVELOPE']) {
    let attempts = 0;
    await assert.rejects(
      () =>
        sendSmtpMessage(
          {
            async sendMail() {
              attempts++;
              throw Object.assign(new Error('Privado: cuenta@gmail.com abcdefghijklmnop token'), {
                code,
                response: 'Datos privados',
              });
            },
          },
          {},
        ),
      (error) => {
        assert.match(error.type, /^SMTP_/);
        assert.ok(!JSON.stringify(error).includes('Privado'));
        assert.ok(!error.message.includes('cuenta@gmail.com'));
        assert.ok(!error.message.includes('abcdefghijklmnop'));
        return true;
      },
    );
    assert.equal(attempts, 1);
  }
  await assert.rejects(() =>
    sendSmtpMessage(
      { sendMail: async () => ({ accepted: [], rejected: ['test@example.invalid'] }) },
      {},
    ),
  );
});

test('mail:verify autentica contra SMTP sin enviar mensajes y sanitiza el rechazo de acceso', async () => {
  const server = await startSmtpServer();
  const env = {
    ...process.env,
    NODE_ENV: 'development',
    MAIL_TRANSPORT: 'smtp',
    MAIL_FROM: '',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: String(server.port),
    SMTP_SECURE: 'false',
    SMTP_USER: 'sender@example.invalid',
    SMTP_PASSWORD: 'test-password',
  };
  const command = () =>
    promisify(execFile)(process.execPath, ['apps/api/scripts/mail-check.mjs', '--verify'], {
      cwd: new URL('../../../../', import.meta.url),
      env,
      timeout: 15000,
    });
  try {
    const { stdout } = await command();
    assert.match(stdout, /autenticación SMTP comprobados/);
    assert.equal(server.authentications, 1);
    assert.equal(server.attempts, 0);
    server.rejectAuthentication = true;
    await assert.rejects(command, (error) => {
      assert.match(error.stderr, /rechazó las credenciales/);
      assert.ok(!error.stderr.includes('Privado'));
      assert.ok(!error.stderr.includes('test-password'));
      return true;
    });
    assert.equal(server.attempts, 0);
  } finally {
    await server.close();
  }
});
