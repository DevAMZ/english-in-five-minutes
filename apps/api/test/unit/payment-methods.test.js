import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardOptions, paymentOptions, requireCardPlan } from '../../src/lib/payment-options.js';
import {
  paymentInstructions,
  verifiedCharge,
  verifiedPoints,
  createOpenpayClient,
} from '../../src/lib/openpay.js';
import { validate } from '../../src/validators/index.js';
import { paymentSchema, externalRefundSchema } from '../../src/validators/payments.js';

test('MSI se determina con el tipo verificado por Openpay, plazos habilitados y mínimos configurados', () => {
  const options = paymentOptions({
    OPENPAY_INSTALLMENTS: '3,6,9,12,18',
    OPENPAY_INSTALLMENT_MINIMUMS: '{"18":"1800.00"}',
  });
  const token = {
    card: { brand: 'visa', type: 'credit', card_number: '411111XXXXXX1111', points_card: true },
  };
  const card = cardOptions(token, 1299, options);
  assert.deepEqual(card.installments, [3, 6, 9, 12]);
  assert.equal(card.last4, '1111');
  assert.equal(card.points, true);
  assert.deepEqual(cardOptions(token, 1899, options).installments, [3, 6, 9, 12, 18]);
  for (const type of ['debit', undefined, 'cash'])
    assert.deepEqual(
      cardOptions({ card: { ...token.card, type } }, 1899, options).installments,
      [],
    );
  assert.equal(
    cardOptions({ card: { brand: 'american_express' } }, 1899, options).brand,
    'american express',
  );
  assert.doesNotThrow(() => requireCardPlan(card, 3, 'NONE'));
  for (const [count, points] of [
    [18, 'NONE'],
    [3, 'MIXED'],
  ])
    assert.throws(() => requireCardPlan(card, count, points));
  assert.throws(() => requireCardPlan({ ...card, points: false }, 1, 'ONLY_POINTS'));
  assert.throws(() => requireCardPlan(card, 1, 'ONLY_POINTS'));
  assert.throws(() => paymentOptions({ OPENPAY_INSTALLMENTS: '24' }));
  assert.throws(() => paymentOptions({ OPENPAY_INSTALLMENT_MINIMUMS: '{"18":-1}' }));
  assert.throws(() => paymentOptions({ OPENPAY_INSTALLMENT_MINIMUMS: '{"03":"300.00"}' }));
  assert.deepEqual(paymentOptions({}).installments, []);
  assert.ok(!JSON.stringify(card).includes('XXXXXX'));
});

test('Las promociones rechazadas no quedan como cobros inciertos y los puntos requieren evidencia del proveedor', async () => {
  const settings = {
    sandbox: true,
    merchantId: 'm1234567890123456789',
    publicKey: 'pk_abc123',
    privateKey: 'sk_abc123',
  };
  for (const code of [3201, 3203, 3204, 3205]) {
    const client = createOpenpayClient(settings, async () => ({
      ok: false,
      status: 412,
      json: async () => ({ error_code: code }),
    }));
    await assert.rejects(
      () => client.createCharge({ method: 'card' }),
      (error) => error.definitive === true,
    );
  }
  const charge = {
    status: 'completed',
    amount: 100,
    card_points: { used: 50, amount: 25, caption: 'Puntos aplicados. ✨' },
  };
  assert.equal(verifiedPoints(charge, 'MIXED').used, 50);
  assert.throws(() => verifiedPoints(charge, 'NONE'));
  assert.throws(() => verifiedPoints(charge, 'ONLY_POINTS'));
  for (const fields of [
    { used: -1 },
    { used: 1.5 },
    { amount: 101 },
    { amount: 0 },
    { caption: 'a'.repeat(1001) },
  ])
    assert.throws(() =>
      verifiedPoints({ ...charge, card_points: { ...charge.card_points, ...fields } }, 'MIXED'),
    );
  assert.equal(verifiedPoints({ ...charge, status: 'in_progress' }, 'ONLY_POINTS'), null);
});

test('Los métodos alternativos rechazan PAN, identidades, importes, cuotas y tokens del cliente', () => {
  for (const method of ['store', 'bank_account', 'alipay']) {
    const body = { reservationId: 1, method };
    assert.equal(validate(paymentSchema, body).method, method);
    for (const extra of [
      { installments: 3 },
      { points: 'MIXED' },
      { tokenId: 'tok1234567890' },
      { deviceSessionId: 'a'.repeat(32) },
      { amount: 1 },
      { userId: 99 },
      { card_number: '4111111111111111' },
      { method: 'kueski' },
    ])
      assert.throws(() => validate(paymentSchema, { ...body, ...extra }));
  }
  assert.throws(() => validate(paymentSchema, { method: 'card', reservationId: 1 }));
  const body = {
    orderId: 'eifm_' + 'a'.repeat(32),
    reason: 'Devolución total confirmada.',
    evidence: 'FOLIO-2026',
    confirm: true,
  };
  assert.doesNotThrow(() => validate(externalRefundSchema, body));
  for (const extra of [
    { confirm: false },
    { evidence: '' },
    { evidence: 'x'.repeat(121) },
    { amount: 1299 },
    { actorId: 1 },
  ])
    assert.throws(() => validate(externalRefundSchema, { ...body, ...extra }));
});

test('La verificación exige el mismo método del intento y valida instrucciones y hosts de códigos de barras', () => {
  const order = 'eifm_' + 'a'.repeat(32),
    charge = {
      id: 'tr1234567890',
      order_id: order,
      method: 'store',
      operation_type: 'in',
      transaction_type: 'charge',
      currency: 'MXN',
      amount: 1299,
      status: 'in_progress',
      payment_method: {
        reference: 'ABC123',
        barcode_url: 'https://sandbox-api.openpay.mx/barcode/ABC123',
      },
    };
  assert.equal(verifiedCharge(charge, order, 'store')[6], null);
  assert.throws(() => verifiedCharge(charge, order, 'card'));
  assert.equal(paymentInstructions(charge).reference, 'ABC123');
  for (const barcode_url of [
    'javascript:alert(1)',
    'https://evil.example/barcode/X',
    'https://sandbox-api.openpay.mx.evil.example/barcode/X',
    'https://user:pass@sandbox-api.openpay.mx/barcode/X',
    'https://sandbox-api.openpay.mx/charges',
  ])
    assert.throws(() =>
      paymentInstructions({ ...charge, payment_method: { ...charge.payment_method, barcode_url } }),
    );
  assert.throws(() => paymentInstructions({ ...charge, payment_method: {} }));
  assert.throws(() =>
    paymentInstructions({
      ...charge,
      payment_method: { ...charge.payment_method, reference: "'; DROP TABLE users; --" },
    }),
  );
  assert.equal(
    paymentInstructions({
      ...charge,
      method: 'bank_account',
      payment_method: { clabe: '012914002014112176', name: 'REF123', bank: 'BBVA' },
    }).clabe,
    '012914002014112176',
  );
});
