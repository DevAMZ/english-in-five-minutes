import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ServiceBroker } from 'moleculer';
import { createResendClient, ResendError } from '../../src/lib/resend.js';
import { mailSettings, assertMailReady } from '../../src/lib/mail-settings.js';
import mailer from '../../src/services/mailer.service.js';
import { config } from '../../src/config.js';
import { hash, newToken } from '../../src/lib/security.js';

const settings = {
  transport: 'resend',
  apiKey: 're_unit_test_not_a_real_key',
  from: 'English in Five Minutes <hola@example.com>',
};
const message = {
  to: 'prueba@example.invalid',
  subject: 'Recupera tu contraseña',
  html: '<p>María José ✨</p>',
  text: 'María José ✨',
};
const response = (status, data, retryAfter = null) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => retryAfter },
  json: async () => data,
});

test('Resend recibe Bearer privado, HTML/texto UTF-8 y una referencia estable por evento', async () => {
  let request;
  const client = createResendClient(settings, {
    fetcher: async (url, options) => {
      request = { url, options };
      return response(200, { id: 'email-test-123' });
    },
  });
  const result = await client.send(message, 'password-reset/event-123');
  assert.equal(result.accepted, true);
  assert.equal(request.url, 'https://api.resend.com/emails');
  assert.equal(request.options.method, 'POST');
  assert.equal(request.options.redirect, 'error');
  assert.equal(request.options.headers.Authorization, `Bearer ${settings.apiKey}`);
  assert.equal(request.options.headers['Idempotency-Key'], 'password-reset/event-123');
  assert.deepEqual(JSON.parse(request.options.body), {
    from: settings.from,
    to: [message.to],
    subject: message.subject,
    html: message.html,
    text: message.text,
  });
});

test('Un timeout y un 5xx se reintentan con exactamente el mismo cuerpo y la misma clave', async () => {
  const requests = [],
    waits = [];
  const client = createResendClient(settings, {
    fetcher: async (url, options) => {
      requests.push(options);
      if (requests.length === 1) throw new Error('Datos privados que no deben exponerse.');
      if (requests.length === 2) return response(503, { message: settings.apiKey });
      return response(200, { id: 'accepted-after-retry' });
    },
    wait: async (ms) => waits.push(ms),
  });
  await client.send(message, 'password-reset/same-event');
  assert.equal(requests.length, 3);
  assert.equal(waits.length, 2);
  assert.equal(new Set(requests.map((item) => item.body)).size, 1);
  assert.equal(new Set(requests.map((item) => item.headers['Idempotency-Key'])).size, 1);
  assert.ok(waits[0] >= 1000 && waits[1] >= 2000);
});

test('Las cuotas, claves incorrectas y rechazos permanentes no generan reintentos ni filtran datos', async () => {
  for (const [status, name, expected] of [
    [401, 'validation_error', 'RESEND_AUTH'],
    [403, 'validation_error', 'RESEND_AUTH'],
    [422, 'validation_error', 'RESEND_REJECTED'],
    [429, 'daily_quota_exceeded', 'RESEND_QUOTA'],
    [429, 'monthly_quota_exceeded', 'RESEND_QUOTA'],
    [409, 'invalid_idempotent_request', 'RESEND_REJECTED'],
  ]) {
    let calls = 0;
    const client = createResendClient(settings, {
      fetcher: async () => {
        calls++;
        return response(status, { name, message: `${settings.apiKey} ${message.to}` });
      },
      wait: async () => assert.fail('No debe reintentar.'),
    });
    await assert.rejects(
      () => client.send(message, 'password-reset/test'),
      (error) => {
        assert.equal(error.type, expected);
        assert.ok(!JSON.stringify(error).includes(settings.apiKey));
        assert.ok(!error.message.includes(message.to));
        return error instanceof ResendError;
      },
    );
    assert.equal(calls, 1);
  }
});

test('Se respeta un límite corto y se abandona un Retry-After largo sin colgar la recuperación', async () => {
  let calls = 0;
  const waits = [];
  const client = createResendClient(settings, {
    fetcher: async () =>
      ++calls === 1
        ? response(429, { name: 'rate_limit_exceeded' }, '2')
        : response(200, { id: 'retry-success' }),
    wait: async (ms) => waits.push(ms),
  });
  await client.send(message, 'password-reset/test');
  assert.equal(calls, 2);
  assert.ok(waits[0] >= 2000 && waits[0] < 2200);
  calls = 0;
  const slow = createResendClient(settings, {
    fetcher: async () => {
      calls++;
      return response(429, { name: 'rate_limit_exceeded' }, '3600');
    },
    wait: async () => assert.fail('No debe esperar una hora.'),
  });
  await assert.rejects(() => slow.send(message, 'password-reset/test'));
  assert.equal(calls, 1);
});

test('Las respuestas incompletas agotan como máximo tres solicitudes', async () => {
  for (const data of [{}, null]) {
    let calls = 0;
    const client = createResendClient(settings, {
      fetcher: async () => {
        calls++;
        return response(200, data);
      },
      wait: async () => {},
    });
    await assert.rejects(
      () => client.send(message, 'password-reset/test'),
      (error) => error.type === 'RESEND_UNAVAILABLE',
    );
    assert.equal(calls, 3);
  }
});

test('La configuración detecta errores sin utilizar el buzón local como alternativa silenciosa', async () => {
  assert.equal(mailSettings({}).transport, 'resend');
  assert.throws(() => mailSettings({ MAIL_TRANSPORT: 'resned' }));
  assert.throws(() =>
    assertMailReady({ ...settings, from: 'Hola <hola@example.com>\r\nBcc: otra@example.com' }),
  );
  assert.throws(() =>
    assertMailReady({ transport: 'file', from: settings.from }, { production: true }),
  );
  assert.throws(() =>
    assertMailReady(
      { ...settings, from: 'Academia <onboarding@resend.dev>' },
      { production: true },
    ),
  );
  assert.doesNotThrow(() => assertMailReady(settings, { production: true }));
  let requests = 0;
  const client = createResendClient(
    { ...settings, apiKey: '' },
    {
      fetcher: async () => {
        requests++;
      },
    },
  );
  await assert.rejects(
    () => client.send(message, 'password-reset/test'),
    (error) => error.type === 'RESEND_NOT_CONFIGURED',
  );
  assert.equal(requests, 0);
});

test('El servicio conserva enlace y acentos; la referencia usa el hash y no el token en claro', async () => {
  const broker = new ServiceBroker({ logger: false });
  const service = broker.createService(mailer);
  service.mail = settings;
  let sent;
  service.resend = {
    async send(body, key) {
      sent = { body, key };
      return { id: 'mailer-id', accepted: true };
    },
  };
  const token = newToken();
  try {
    await broker.start();
    const result = await broker.call('mailer.passwordReset', {
      email: message.to,
      firstName: 'María José <script>✨</script>',
      token,
    });
    assert.equal(result.accepted, true);
    assert.equal(sent.key, `password-reset/${hash(token)}`);
    assert.ok(!sent.key.includes(token));
    assert.ok(sent.body.text.includes(`/restablecer-contrasena#${token}`));
    assert.match(sent.body.text, /20 minutos/);
    assert.match(sent.body.html, /lang="es"/);
    assert.match(sent.body.html, /María José &lt;script&gt;✨&lt;\/script&gt;/);
    assert.ok(sent.body.html.includes(config.appUrl));
  } finally {
    await broker.stop();
  }
});
