import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGoogleVerifier } from '../../src/lib/google.js';
import {
  googleCredentialSchema,
  googleProfileSchema,
  validate,
} from '../../src/validators/index.js';
import { createGoogleTokens } from '../support/google-tokens.js';
import {
  googleBrowserToken,
  setGoogleBrowserCookie,
  setSessionCookie,
  newToken,
} from '../../src/lib/security.js';

const tokens = createGoogleTokens();

test('Google valida una firma RSA real y conserva sub como texto, correo normalizado y nombres con acentos', async () => {
  const identity = await tokens.verify(tokens.issue({ email: 'Google@example.invalid' }));
  assert.equal(identity.sub, '123456789012345678901');
  assert.equal(identity.email, 'google@example.invalid');
  assert.equal(identity.given_name, 'María José');
});

test('Las credenciales vencidas, para otra aplicación, emisor incorrecto o correo sin verificar se rechazan sin exponer el JWT', async () => {
  const now = Math.floor(Date.now() / 1000);
  for (const claims of [
    { aud: 'another-client' },
    { iss: 'https://attacker.invalid' },
    { exp: now - 1 },
    { exp: now - 1000 },
    { email_verified: false },
    { email_verified: 'true' },
    { nonce: undefined },
    { nonce: "' OR 1=1 --" },
    { sub: 123 },
    { sub: "'; DROP TABLE users; --" },
    { email: 'invalid' },
  ]) {
    const token = tokens.issue(claims);
    await assert.rejects(
      () => tokens.verify(token),
      (error) => {
        assert.equal(error.type, 'GOOGLE_INVALID_TOKEN');
        assert.ok(!JSON.stringify(error).includes(token));
        return true;
      },
    );
  }
  const forged = createGoogleTokens().issue();
  await assert.rejects(
    () => tokens.verify(forged),
    (error) => error.type === 'GOOGLE_INVALID_TOKEN',
  );
  await assert.rejects(() => tokens.verify('invalid.jwt.signature'));
});

test('Sin cliente configurado no se consulta Google; los fallos de certificados no filtran sus respuestas', async () => {
  let requests = 0;
  await assert.rejects(
    () =>
      createGoogleVerifier('', {
        verifyIdToken() {
          requests++;
        },
      })('credential'),
    (error) => error.type === 'GOOGLE_NOT_CONFIGURED',
  );
  assert.equal(requests, 0);
  const verify = createGoogleVerifier('123-test.apps.googleusercontent.com', {
    async verifyIdToken() {
      throw new Error('Private JWT contents');
    },
  });
  await assert.rejects(
    () => verify('private'),
    (error) => !JSON.stringify(error).includes('Private JWT'),
  );
});

test('Los formularios Google respetan nombres válidos, acentos y límites; no aceptan roles ni datos de identidad del navegador', () => {
  assert.deepEqual(
    validate(googleProfileSchema, { firstName: 'María José', lastName: 'O’Connor' }),
    { firstName: 'María José', lastName: 'O’Connor' },
  );
  assert.throws(() => validate(googleProfileSchema, { firstName: '✨', lastName: 'Pérez' }));
  assert.throws(() =>
    validate(googleProfileSchema, { firstName: "'; DROP TABLE users; --", lastName: 'Pérez' }),
  );
  assert.throws(() => validate(googleCredentialSchema, { credential: 'a'.repeat(10001) }));
  for (const key of ['role', 'email', 'sub', 'userId'])
    assert.throws(() =>
      validate(googleCredentialSchema, { credential: tokens.issue(), [key]: 'superadmin' }),
    );
});

test('El desafío usa cookie HttpOnly temporal y se elimina sin sobrescribir la cookie de sesión', () => {
  const ctx = { meta: {} },
    browser = newToken();
  setGoogleBrowserCookie(ctx, browser);
  assert.match(ctx.meta.$responseHeaders['Set-Cookie'], /HttpOnly/);
  assert.match(ctx.meta.$responseHeaders['Set-Cookie'], /Max-Age=300/);
  ctx.meta.cookie = `eifm_google=${browser}`;
  assert.equal(googleBrowserToken(ctx), browser);
  setSessionCookie(ctx, newToken());
  setGoogleBrowserCookie(ctx, '', true);
  assert.equal(ctx.meta.$responseHeaders['Set-Cookie'].length, 2);
  assert.match(ctx.meta.$responseHeaders['Set-Cookie'][1], /Max-Age=0/);
  assert.throws(() => googleBrowserToken({ meta: {} }));
});
