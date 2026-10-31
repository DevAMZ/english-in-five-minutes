import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createOpenpayClient,
  OpenpayError,
  verifiedCharge,
  actionUrl,
  sandboxReady,
} from '../../src/lib/openpay.js';
import { paymentSchema, orderSchema, adminPaymentsSchema } from '../../src/validators/payments.js';
import { validate } from '../../src/validators/index.js';

const settings = {
  sandbox: true,
  merchantId: 'm1234567890123456789',
  publicKey: 'pk_abc123',
  privateKey: 'sk_abc123',
};
const order = `eifm_${'a'.repeat(32)}`;
const charge = {
  id: 'tr1234567890123456789',
  order_id: order,
  amount: 1299.99,
  currency: 'MXN',
  status: 'completed',
  method: 'card',
  transaction_type: 'charge',
  operation_type: 'in',
  card: { card_number: '411111XXXXXX1111', brand: 'visa', cvv2: '110', holder_name: 'María José' },
};

test('El API de pagos solo acepta reserva, token y dispositivo; nunca precio, usuario ni tarjeta', () => {
  const valid = { reservationId: 1, tokenId: 'tok1234567890', deviceSessionId: 'a'.repeat(32) };
  assert.deepEqual(validate(paymentSchema, valid), valid);
  for (const extra of [
    { amount: 1 },
    { userId: 99 },
    { status: 'paid' },
    { card_number: '4111111111111111' },
    { cvv2: '110' },
  ])
    assert.throws(() => validate(paymentSchema, { ...valid, ...extra }));
  for (const reservationId of [true, 0, -1, '1 OR 1=1', '1; DROP TABLE payment_orders'])
    assert.throws(() => validate(paymentSchema, { ...valid, reservationId }));
  assert.throws(() => validate(orderSchema, { orderId: `${order}/../charges` }));
  assert.throws(() => validate(adminPaymentsSchema, { limit: 50000 }));
});

test('La integración sandbox bloquea producción y no admite hosts configurables', async () => {
  let requests = 0;
  const client = createOpenpayClient({ ...settings, sandbox: false }, () => {
    requests++;
  });
  assert.equal(sandboxReady(settings), true);
  await assert.rejects(
    () => client.getCharge(charge.id),
    (error) => error.type === 'OPENPAY_NOT_CONFIGURED',
  );
  assert.equal(requests, 0);
});

test('Openpay recibe Basic privado y la IP del socket; los errores no revelan credenciales', async () => {
  let request;
  const client = createOpenpayClient(settings, async (url, options) => {
    request = { url, options };
    return { ok: true, json: async () => charge };
  });
  await client.createCharge({ order_id: order }, '::ffff:127.0.0.1');
  assert.equal(request.url, `https://sandbox-api.openpay.mx/v1/${settings.merchantId}/charges`);
  assert.equal(
    request.options.headers.Authorization,
    `Basic ${Buffer.from(`${settings.privateKey}:`).toString('base64')}`,
  );
  assert.equal(request.options.headers['X-Forwarded-For'], '127.0.0.1');
  assert.equal(request.options.redirect, 'error');
});

test('Un timeout, 5xx, duplicado o respuesta inválida nunca se interpreta como rechazo definitivo', async () => {
  for (const [status, code, expected] of [
    [402, 3001, true],
    [409, 1006, false],
    [500, 3001, false],
    [401, 1002, false],
  ]) {
    const client = createOpenpayClient(settings, async () => ({
      ok: false,
      status,
      json: async () => ({ error_code: code, description: settings.privateKey }),
    }));
    await assert.rejects(
      () => client.createCharge({}, '127.0.0.1'),
      (error) => {
        assert.equal(error.definitive, expected);
        assert.ok(!error.message.includes(settings.privateKey));
        return error instanceof OpenpayError;
      },
    );
  }
  const client = createOpenpayClient(settings, async () => {
    throw new Error('red privada');
  });
  await assert.rejects(
    () => client.createCharge({}),
    (error) => error.providerCode === 'connection_uncertain' && !error.definitive,
  );
});

test('La conciliación filtra por orden y no recorre el historial completo del comercio', async () => {
  let called;
  const client = createOpenpayClient(settings, async (url) => {
    called = url;
    return { ok: true, json: async () => [charge] };
  });
  assert.equal((await client.findCharge(order)).id, charge.id);
  assert.ok(called.endsWith(`/charges?order_id=${order}&limit=2`));
  const duplicate = createOpenpayClient(settings, async () => ({
    ok: true,
    json: async () => [charge, charge],
  }));
  await assert.rejects(
    () => duplicate.findCharge(order),
    (error) => error.providerCode === 'multiple_provider_charges',
  );
});

test('Se conserva solo marca y últimos cuatro dígitos; otra orden o una autorización no se acepta', () => {
  const values = verifiedCharge(charge, order);
  assert.equal(values[6], '1111');
  assert.equal(values[7], 'visa');
  assert.ok(!JSON.stringify(values).includes('110'));
  assert.ok(!JSON.stringify(values).includes('María'));
  for (const changes of [
    { order_id: 'foreign' },
    { method: 'bank_account' },
    { transaction_type: 'payout' },
    { amount: -1 },
    { amount: 1.111 },
  ])
    assert.throws(() => verifiedCharge({ ...charge, ...changes }, order));
});

test('El enlace de 3D Secure solo permite HTTPS de Openpay sandbox, sin credenciales ni puertos', () => {
  const url = 'https://sandbox-api.openpay.mx/v1/merchant/charges/tr1/redirect';
  assert.equal(actionUrl(url), url);
  for (const value of [
    'javascript:alert(1)',
    'https://evil.example',
    'https://sandbox-api.openpay.mx.evil.example',
    'http://sandbox-api.openpay.mx',
    'https://sandbox-api.openpay.mx@evil.example',
    'https://user:pass@sandbox-api.openpay.mx',
    'https://sandbox-api.openpay.mx:8443/',
  ])
    assert.equal(actionUrl(value), null);
});
