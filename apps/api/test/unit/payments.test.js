import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createOpenpayClient,
  OpenpayError,
  verifiedCharge,
  actionUrl,
  sandboxReady,
  verifiedRefund,
} from '../../src/lib/openpay.js';
import {
  paymentSchema,
  orderSchema,
  adminPaymentsSchema,
  reassignSchema,
  refundSchema,
  webhookSchema,
} from '../../src/validators/payments.js';
import { validate } from '../../src/validators/index.js';
import paymentService from '../../src/services/payments.service.js';

const settings = {
  sandbox: true,
  merchantId: 'm1234567890123456789',
  publicKey: 'pk_abc123',
  privateKey: 'sk_abc123',
};

test('El webhook acepta metadatos nulos en la verificación sin exigir una transacción de cargo', () => {
  for (const transaction of [undefined, null]) {
    const event = validate(webhookSchema, {
      type: 'verification',
      event_date: null,
      transaction,
      verification_code: 'sandbox-code-123',
    });
    assert.equal(event.verification_code, 'sandbox-code-123');
  }
  assert.equal(
    validate(webhookSchema, {
      type: 'charge.succeeded',
      transaction: { id: 'tr1234567890' },
      verification_code: null,
    }).transaction.id,
    'tr1234567890',
  );
});

test('Los eventos de cargo siempre exigen una transacción con identificador válido', () => {
  for (const transaction of [undefined, null, {}, { id: '../charges' }, { id: '' }]) {
    assert.throws(() => validate(webhookSchema, { type: 'charge.succeeded', transaction }));
  }
});

test('El diagnóstico de un webhook inválido solo registra nombres de campos, sin códigos ni credenciales', async () => {
  const warnings = [];
  const context = {
    authorizeWebhook: () => {},
    logger: { warn: (...args) => warnings.push(args) },
  };
  await assert.rejects(
    () =>
      paymentService.actions.webhook.handler.call(context, {
        meta: { authorization: 'Basic do-not-log-credentials' },
        params: {
          type: 'charge.succeeded',
          transaction: null,
          verification_code: 'do-not-log-code',
        },
      }),
    (error) => error.code === 422,
  );
  assert.deepEqual(warnings, [
    ['Openpay: formato de notificación rechazado.', { fields: ['transaction'] }],
  ]);
  assert.equal(JSON.stringify(warnings).includes('do-not-log'), false);
});
const order = `eifm_${'a'.repeat(32)}`;

test('Las comprobaciones autenticadas GET y POST vacío no consultan ni modifican datos', async () => {
  let authorized = 0;
  const context = {
    authorizeWebhook: () => {
      authorized++;
    },
  };
  for (const [webhookMethod, params] of [
    ['GET', { ignored: 'query' }],
    ['POST', {}],
  ]) {
    assert.deepEqual(
      await paymentService.actions.webhook.handler.call(context, {
        meta: { webhookMethod },
        params,
      }),
      { received: true },
    );
  }
  assert.equal(authorized, 2);
});

test('La verificación identificada por su código no se interpreta como un cargo', async () => {
  const calls = [];
  const context = { authorizeWebhook: () => {} };
  const result = await paymentService.actions.webhook.handler.call(context, {
    meta: { webhookMethod: 'POST' },
    params: { verification_code: 'sandbox-code-123', transaction: null },
    call: async (name, params) => {
      calls.push({ name, params });
      return [];
    },
  });
  assert.deepEqual(result, { received: true });
  assert.deepEqual(calls, [
    {
      name: 'db.procedure',
      params: { name: 'sp_openpay_verification_save', params: ['sandbox-code-123'] },
    },
  ]);
});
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

test('El API de pagos acepta la reserva y opciones permitidas; nunca precio, usuario ni tarjeta', () => {
  const valid = { reservationId: 1, tokenId: 'tok1234567890', deviceSessionId: 'a'.repeat(32) };
  assert.deepEqual(validate(paymentSchema, valid), {
    ...valid,
    method: 'card',
    installments: 1,
    points: 'NONE',
  });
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

test('Resolver exige motivo, destino válido y confirmación de devolución, sin permitir importe ni actor del cliente', () => {
  const reassign = { orderId: order, scheduleId: 2, reason: 'Cambio acordado con José ✨' };
  assert.deepEqual(validate(reassignSchema, reassign), reassign);
  const refund = { orderId: order, reason: 'Devolución total.', confirm: true };
  assert.deepEqual(validate(refundSchema, refund), refund);
  for (const reason of ['', '   ', '\n\t', 'x'.repeat(251)]) {
    assert.throws(() => validate(reassignSchema, { ...reassign, reason }));
    assert.throws(() => validate(refundSchema, { ...refund, reason }));
  }
  for (const scheduleId of [0, true, '1 OR 1=1'])
    assert.throws(() => validate(reassignSchema, { ...reassign, scheduleId }));
  assert.throws(() => validate(refundSchema, { ...refund, confirm: false }));
  assert.throws(() => validate(refundSchema, { ...refund, amount: 1 }));
  assert.throws(() => validate(reassignSchema, { ...reassign, actorId: 1 }));
});

test('La devolución exige evidencia de salida por el total y moneda del cargo correcto', () => {
  const refund = {
    id: 'refund1234567890',
    amount: 1299.99,
    currency: 'MXN',
    method: 'card',
    operation_type: 'out',
    transaction_type: 'refund',
    status: 'completed',
  };
  assert.equal(verifiedRefund({ ...charge, refund }, order).id, refund.id);
  for (const changes of [
    { amount: 1 },
    { currency: 'USD' },
    { operation_type: 'in' },
    { transaction_type: 'charge' },
    { id: '../foreign' },
    { amount: 0 },
  ]) {
    assert.throws(() => verifiedRefund({ ...charge, refund: { ...refund, ...changes } }, order));
  }
  assert.throws(() => verifiedRefund({ ...charge, refund, order_id: 'foreign' }, order));
  assert.equal(verifiedRefund(charge, order), null);
});

test('El adaptador solo devuelve mediante el endpoint sandbox y bloquea identificadores manipulados y producción', async () => {
  let invocation;
  const client = createOpenpayClient(settings, async (url, options) => {
    invocation = { url, options };
    return { ok: true, json: async () => charge };
  });
  await client.refundCharge(charge.id, '1299.99', 'Devolución a María ✨');
  assert.equal(
    invocation.url,
    `https://sandbox-api.openpay.mx/v1/${settings.merchantId}/charges/${charge.id}/refund`,
  );
  assert.deepEqual(JSON.parse(invocation.options.body), {
    amount: 1299.99,
    description: 'Devolución a María ✨',
  });
  assert.throws(() => client.refundCharge('../foreign', '1.00', 'Cambio.'));
  const blocked = createOpenpayClient({ ...settings, sandbox: false });
  await assert.rejects(
    () => blocked.refundCharge(charge.id, '1.00', 'Cambio.'),
    (error) => error.type === 'OPENPAY_NOT_CONFIGURED',
  );
});
