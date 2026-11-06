import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';
import bcrypt from 'bcrypt';
import { config, projectRoot } from '../../src/config.js';
import { sqlStatements } from '../../src/lib/sql-script.js';
import { executeProcedure, first } from '../../src/repositories/procedures.js';
import { createDatabasePool } from '../../src/repositories/pool.js';
import { createBroker } from '../../src/broker.js';
import { OpenpayError } from '../../src/lib/openpay.js';
import { testAccount } from '../support/mysql-account.js';
import { openpayHttpSimulator } from '../support/openpay-http-simulator.js';

const suffix = randomBytes(6).toString('hex'),
  database = `eifm_test_${suffix}`,
  username = database;
const runtimeConfig = {
  ...config.db,
  database,
  user: username,
  password: randomBytes(24).toString('hex'),
};
const password = 'Contraseña de pruebas 2026';
let admin,
  runtime,
  pool,
  actor,
  course,
  userHash,
  serial = 0;
const orderId = () => `eifm_${randomBytes(16).toString('hex')}`;
const providerId = () => `tr${randomBytes(9).toString('hex')}`;
const call = (name, params) => executeProcedure(runtime, name, params);
const concurrent = (name, params) => executeProcedure(pool, name, params);
const expire = (id) =>
  admin.execute(
    'UPDATE reservations SET expires_at = UTC_TIMESTAMP() - INTERVAL 1 SECOND WHERE id = ?',
    [id],
  );
const apply = (order, changes = {}) => {
  const data = {
    id: providerId(),
    amount: '1299.99',
    currency: 'MXN',
    status: 'completed',
    url: null,
    ...changes,
  };
  return call('sp_payment_apply', [
    order,
    data.id,
    data.amount,
    data.currency,
    data.status,
    data.url,
    '1111',
    'visa',
  ]);
};
async function newUser(label = 'alumna') {
  return first(
    await call('sp_auth_signup', [
      'María José',
      'Muñoz',
      `${label}-${++serial}@example.invalid`,
      null,
      userHash,
    ]),
  ).id;
}
async function schedule(capacity = 1) {
  const date = new Date(Date.now() + 86400000 * 10 + ++serial * 60000);
  const start = date.toISOString().slice(0, 16).replace('T', ' ') + ':00';
  const end =
    new Date(date.getTime() + 3600000).toISOString().slice(0, 16).replace('T', ' ') + ':00';
  return first(
    await call('sp_schedule_save', [actor, null, course, start, end, capacity, 'active']),
  ).id;
}
async function held(scheduleId = null, user = null) {
  const schedule = scheduleId || (await newSchedule());
  const owner = user || (await newUser());
  const reservation = first(await call('sp_reservation_hold', [owner, schedule]));
  const payment = first(await call('sp_payment_begin', [owner, reservation.id, orderId()]));
  return { schedule, user: owner, reservation: reservation.id, order: payment.order_id, payment };
}
const newSchedule = schedule;

async function reviewed(changes = {}) {
  const item = await held(),
    id = providerId();
  await call('sp_reservation_cancel', [item.user, item.reservation]);
  const amount = changes.amount || '1299.99',
    currency = changes.currency || 'MXN';
  await apply(item.order, { id, amount, currency });
  await call('sp_payment_verify', [item.order, id, amount, currency, 'completed', false]);
  return { ...item, provider: id, amount, currency };
}

before(async () => {
  // Configuración del comercio simulado; no depende de los plazos del .env personal.
  config.openpay.installments = [3, 6, 9, 12, 18];
  config.openpay.minimums = {};
  config.openpay.alipay = true;
  admin = await mysql.createConnection({
    ...config.db,
    database: undefined,
    user: process.env.DB_ADMIN_USER || 'root',
    password: process.env.DB_ADMIN_PASSWORD || '',
  });
  await admin.query(
    `CREATE DATABASE ${mysql.escapeId(database)} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
  );
  await admin.changeUser({ database });
  for (const file of (await readdir(path.join(projectRoot, 'database/migrations')))
    .filter((file) => file.endsWith('.sql'))
    .sort()) {
    for (const statement of sqlStatements(
      await readFile(path.join(projectRoot, 'database/migrations', file), 'utf8'),
    ))
      await admin.query(statement);
  }
  await admin.query(
    `CREATE USER ${testAccount(username)} IDENTIFIED BY ${mysql.escape(runtimeConfig.password)}`,
  );
  await admin.query(`GRANT EXECUTE ON ${mysql.escapeId(database)}.* TO ${testAccount(username)}`);
  runtime = await mysql.createConnection(runtimeConfig);
  await runtime.execute('CALL sp_connection_configure()');
  pool = createDatabasePool({ ...runtimeConfig, connectionLimit: 10, queueLimit: 100 });
  userHash = await bcrypt.hash(password, 12);
  actor = await newUser('admin');
  await admin.execute("UPDATE users SET role = 'superadmin' WHERE id = ?", [actor]);
  course = first(
    await call('sp_course_save', [
      actor,
      null,
      'english-payments',
      'Inglés para entrevistas ✨',
      'Tu próximo paso.',
      'Práctica con José.',
      '1299.99',
      'intermediate',
      'published',
    ]),
  ).id;
});
after(async () => {
  await pool?.end();
  await runtime?.end();
  if (admin) {
    if (!/^eifm_test_[a-f0-9]{12}$/.test(database) || !/^eifm_test_[a-f0-9]{12}$/.test(username))
      throw new Error('Recurso temporal inesperado.');
    await admin.query(`DROP DATABASE IF EXISTS ${mysql.escapeId(database)}`);
    await admin.query(`DROP USER IF EXISTS ${testAccount(username)}`);
    await admin.end();
  }
});

test('Veinte inicios simultáneos crean una sola orden durable y mantienen el precio de la reserva', async () => {
  const user = await newUser(),
    id = await schedule();
  const reservation = first(await call('sp_reservation_hold', [user, id]));
  const results = await Promise.all(
    Array.from({ length: 20 }, () =>
      concurrent('sp_payment_begin', [user, reservation.id, orderId()]),
    ),
  );
  assert.equal(results.map(first).filter((row) => row.created).length, 1);
  assert.equal(new Set(results.map((sets) => first(sets).order_id)).size, 1);
  assert.equal(first(results[0]).amount, '1299.99');
  assert.equal(first(results[0]).course_title_snapshot, 'Inglés para entrevistas ✨');
  const checkout = first(await call('sp_payment_checkout', [user, reservation.id]));
  assert.equal(checkout.order_id, first(results[0]).order_id);
});

test('Un pago confirma una sola inscripción y veinte notificaciones no duplican la bitácora', async () => {
  const item = await held(),
    id = providerId();
  const params = [item.order, id, '1299.99', 'MXN', 'completed', null, '1111', 'visa'];
  const results = await Promise.all(
    Array.from({ length: 20 }, () => concurrent('sp_payment_apply', params)),
  );
  assert.ok(results.map(first).every((row) => row.status === 'paid'));
  const [[reservation]] = await admin.execute('SELECT status FROM reservations WHERE id = ?', [
    item.reservation,
  ]);
  assert.equal(reservation.status, 'confirmed');
  const [[audit]] = await admin.execute(
    "SELECT COUNT(*) AS total FROM audit_logs WHERE entity = 'payment_orders' AND entity_id = ? AND action = 'payment.paid'",
    [item.payment.id],
  );
  assert.equal(audit.total, 1);
  assert.equal(first(await apply(item.order, { id, status: 'in_progress' })).status, 'paid');
  await assert.rejects(
    () => apply(item.order),
    (error) => error.sqlMessage === 'PAYMENT_ID_MISMATCH',
  );
});

test('Un pago tardío confirma si todavía hay cupo', async () => {
  const item = await held();
  await expire(item.reservation);
  assert.equal(first(await apply(item.order)).status, 'paid');
  assert.equal(
    first(await call('sp_payment_checkout', [item.user, item.reservation])).status,
    'confirmed',
  );
});

test('Un pago tardío sin cupo pasa a revisión y no quita el lugar de otro alumno', async () => {
  const item = await held();
  await expire(item.reservation);
  const other = await newUser();
  const second = first(await call('sp_reservation_hold', [other, item.schedule]));
  const payment = first(await apply(item.order));
  assert.equal(payment.status, 'review');
  assert.equal(payment.reason, 'no_capacity');
  assert.ok(payment.paid_at);
  assert.equal(first(await call('sp_payment_checkout', [other, second.id])).status, 'held');
});

test('Dos pagos tardíos concurrentes para un lugar producen una inscripción y una revisión', async () => {
  const firstItem = await held();
  await expire(firstItem.reservation);
  const secondItem = await held(firstItem.schedule);
  await expire(secondItem.reservation);
  const results = await Promise.all(
    [firstItem, secondItem].map((item) =>
      concurrent('sp_payment_apply', [
        item.order,
        providerId(),
        '1299.99',
        'MXN',
        'completed',
        null,
        null,
        null,
      ]),
    ),
  );
  assert.deepEqual(results.map((sets) => first(sets).status).sort(), ['paid', 'review']);
});

test('Un pago después de cancelar o después del inicio queda en revisión aunque haya cupo', async () => {
  const cancelled = await held();
  await call('sp_reservation_cancel', [cancelled.user, cancelled.reservation]);
  const cancelledPayment = first(await apply(cancelled.order));
  assert.equal(cancelledPayment.status, 'review');
  assert.equal(cancelledPayment.reason, 'reservation_cancelled');
  assert.equal(
    first(await call('sp_payment_checkout', [cancelled.user, cancelled.reservation])).status,
    'cancelled',
  );
  const started = await held();
  await admin.execute(
    'UPDATE course_schedules SET starts_at = UTC_TIMESTAMP() - INTERVAL 1 HOUR WHERE id = ?',
    [started.schedule],
  );
  const startedPayment = first(await apply(started.order));
  assert.equal(startedPayment.status, 'review');
  assert.equal(startedPayment.reason, 'schedule_started');
});

test('Un pago para un horario reprogramado o cambiado de curso pasa a revisión', async () => {
  for (const change of ['dates', 'course']) {
    const item = await held();
    await expire(item.reservation);
    const [[saved]] = await admin.execute('SELECT * FROM course_schedules WHERE id = ?', [
      item.schedule,
    ]);
    const nextCourse =
      change === 'course'
        ? first(
            await call('sp_course_save', [
              actor,
              null,
              `replacement-${++serial}`,
              'Otro curso',
              'Otra experiencia.',
              'Práctica de inglés.',
              '1200.00',
              'beginner',
              'published',
            ]),
          ).id
        : course;
    const start = change === 'dates' ? '2090-01-01 12:00:00' : saved.starts_at;
    const end = change === 'dates' ? '2090-01-01 13:00:00' : saved.ends_at;
    await call('sp_schedule_save', [actor, item.schedule, nextCourse, start, end, 1, 'active']);
    const payment = first(await apply(item.order));
    assert.equal(payment.status, 'review');
    assert.equal(payment.reason, 'schedule_changed');
  }
});

test('Desactivar un horario conserva el derecho de pago de su apartado vigente', async () => {
  const item = await held();
  const [[saved]] = await admin.execute('SELECT * FROM course_schedules WHERE id = ?', [
    item.schedule,
  ]);
  await call('sp_schedule_save', [
    actor,
    item.schedule,
    course,
    saved.starts_at,
    saved.ends_at,
    1,
    'inactive',
  ]);
  assert.equal(first(await apply(item.order)).status, 'paid');
});

test('La diferencia de importe o moneda nunca confirma una inscripción', async () => {
  for (const changes of [{ amount: '1.00' }, { currency: 'USD' }]) {
    const item = await held(),
      payment = first(await apply(item.order, changes));
    assert.equal(payment.status, 'review');
    assert.equal(payment.reason, 'amount_mismatch');
    assert.equal(
      first(await call('sp_payment_checkout', [item.user, item.reservation])).status,
      'held',
    );
  }
});

test('Un rechazo definitivo permite otro intento; la incertidumbre reutiliza el mismo', async () => {
  const item = await held();
  await call('sp_payment_note', [item.order, 'openpay_3001', true]);
  const next = first(await call('sp_payment_begin', [item.user, item.reservation, orderId()]));
  assert.equal(next.created, 1);
  assert.notEqual(next.order_id, item.order);
  await call('sp_payment_note', [next.order_id, 'connection_uncertain', false]);
  const replay = first(await call('sp_payment_begin', [item.user, item.reservation, orderId()]));
  assert.equal(replay.created, 0);
  assert.equal(replay.order_id, next.order_id);
  // Un pago tardío del intento anterior se conserva para revisión sin perder el intento actual.
  const old = first(await apply(item.order));
  assert.equal(old.status, 'review');
  assert.equal(old.reason, 'another_payment');
});

test('Un evento atrasado en proceso no reactiva un intento rechazado ni bloquea su reemplazo', async () => {
  const item = await held(),
    id = providerId();
  assert.equal(first(await apply(item.order, { id, status: 'failed' })).status, 'failed');
  const replacement = first(
    await call('sp_payment_begin', [item.user, item.reservation, orderId()]),
  );
  assert.equal(replacement.created, 1);
  assert.equal(first(await apply(item.order, { id, status: 'in_progress' })).status, 'failed');
});

test('No se cobra una reserva vencida, ajena o cancelada y los listados respetan permisos y límites', async () => {
  const item = await held(),
    other = await newUser();
  await assert.rejects(
    () => call('sp_payment_get', [other, item.order]),
    (error) => error.sqlMessage === 'NOT_FOUND',
  );
  await assert.rejects(
    () => call('sp_payment_checkout', [other, item.reservation]),
    (error) => error.sqlMessage === 'NOT_FOUND',
  );
  await assert.rejects(
    () => call('sp_payment_begin', [other, item.reservation, orderId()]),
    (error) => error.sqlMessage === 'NOT_FOUND',
  );
  await assert.rejects(
    () => call('sp_payments_admin', [other, '', '', 1, 20]),
    (error) => error.sqlMessage === 'FORBIDDEN',
  );
  await assert.rejects(
    () => call('sp_payments_mine', [other, 1, 50000]),
    (error) => error.sqlMessage === 'VALIDATION',
  );
  assert.equal((await call('sp_payments_mine', [other, 1, 20]))[1][0].total, 0);
  const injection = "'; DROP TABLE users; SELECT SLEEP(5); --";
  assert.equal((await call('sp_payment_lookup', [injection]))[0].length, 0);
  await assert.rejects(
    () => call('sp_payment_get', [item.user, injection]),
    (error) => error.sqlMessage === 'NOT_FOUND',
  );
  await assert.rejects(
    () => call('sp_payment_begin', [item.user, item.reservation, injection]),
    (error) => error.sqlMessage === 'VALIDATION',
  );
  await assert.rejects(
    () => apply(injection),
    (error) => error.sqlMessage === 'NOT_FOUND',
  );
  await call('sp_payment_note', [item.order, injection, false]);
  assert.equal(first(await call('sp_payment_get', [item.user, item.order])).reason, injection);
  await call('sp_openpay_verification_save', [injection]);
  assert.equal(first(await call('sp_openpay_verification_get', [actor])).code, injection);
  assert.equal((await call('sp_payments_admin', [actor, '', injection, 1, 20]))[1][0].total, 0);
  await assert.rejects(
    () => runtime.query('SELECT * FROM payment_orders'),
    (error) => error.code === 'ER_TABLEACCESS_DENIED_ERROR',
  );
  const scheduleId = await schedule(),
    user = await newUser();
  const reservation = first(await call('sp_reservation_hold', [user, scheduleId]));
  await expire(reservation.id);
  await assert.rejects(
    () => call('sp_payment_begin', [user, reservation.id, orderId()]),
    (error) => error.sqlMessage === 'PAYMENT_RESERVATION_EXPIRED',
  );
});

async function httpFixture(run) {
  const broker = createBroker({ logger: false });
  const db = broker.getLocalService('db');
  await db.pool.end();
  db.pool = createDatabasePool(runtimeConfig);
  broker.getLocalService('gateway').settings.port = 0;
  const service = broker.getLocalService('payments');
  await broker.start();
  const base = `http://127.0.0.1:${broker.getLocalService('gateway').server.address().port}/api`;
  const request = async (
    url,
    {
      method = 'GET',
      body,
      cookie,
      origin = config.origin,
      authorization,
      contentType = 'application/json',
    } = {},
  ) => {
    const response = await fetch(`${base}${url}`, {
      method,
      headers: {
        ...(origin ? { Origin: origin } : {}),
        ...(body && contentType ? { 'Content-Type': contentType } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...(authorization ? { Authorization: authorization } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return {
      status: response.status,
      data: await response.json(),
      cookie: response.headers.get('set-cookie')?.split(';')[0],
    };
  };
  const login = async (user) => {
    const [[row]] = await admin.execute('SELECT email FROM users WHERE id = ?', [user]);
    return (await request('/auth/login', { method: 'POST', body: { email: row.email, password } }))
      .cookie;
  };
  try {
    await run({ request, login, service });
  } finally {
    await broker.stop();
  }
}
const chargeData = (order, id, status = 'completed') => ({
  id,
  order_id: order,
  amount: 1299.99,
  currency: 'MXN',
  status,
  method: 'card',
  operation_type: 'in',
  transaction_type: 'charge',
  card: { card_number: '411111XXXXXX1111', brand: 'visa' },
});

test('HTTP: checkout y cargo calculan el precio en el servidor, rechazan manipulación y no cobran dos veces', async () => {
  await httpFixture(async ({ request, login, service }) => {
    const user = await newUser(),
      scheduleId = await schedule(),
      reservation = first(await call('sp_reservation_hold', [user, scheduleId]));
    const cookie = await login(user);
    let count = 0;
    service.provider = {
      ready() {},
      async createCharge(body) {
        count++;
        assert.equal(body.amount, 1299.99);
        assert.equal(body.customer.name, 'María José');
        assert.equal(body.use_3d_secure, true);
        return chargeData(body.order_id, providerId());
      },
    };
    const body = {
      reservationId: reservation.id,
      tokenId: 'token123456789',
      deviceSessionId: 'a'.repeat(32),
    };
    assert.equal((await request('/payments', { method: 'POST', body })).status, 401);
    assert.equal(
      (await request('/payments', { method: 'POST', cookie, body: { ...body, amount: 1 } })).status,
      422,
    );
    assert.equal(
      (await request('/payments', { method: 'POST', cookie, body, origin: 'https://evil.example' }))
        .status,
      403,
    );
    const responses = await Promise.all(
      Array.from({ length: 8 }, () => request('/payments', { method: 'POST', cookie, body })),
    );
    assert.equal(count, 1);
    assert.equal(responses.filter((response) => response.status === 201).length, 1);
    assert.ok(responses.every((response) => [200, 201].includes(response.status)));
    const order = responses[0].data.payment.order_id;
    const payment = (await request(`/payments/${order}`, { cookie })).data.payment;
    assert.equal(payment.status, 'paid');
    assert.ok(!JSON.stringify(payment).includes('password_hash'));
    assert.ok(!JSON.stringify(payment).includes('cvv'));
    assert.equal(
      (await request(`/payments/${order}`, { cookie: await login(await newUser()) })).status,
      404,
    );
    assert.equal((await request('/admin/payments', { cookie })).status, 403);
    for (const internal of ['/payments/webhook', '/payments/reconcile', '/db/procedure'])
      assert.equal((await request(internal, { method: 'POST', cookie, body: {} })).status, 404);
    const settings = (await request('/payments/config')).data;
    assert.equal(Object.hasOwn(settings, 'privateKey'), false);
  });
});

test('HTTP: un timeout conserva la orden y su conciliación no vuelve a enviar un cargo', async () => {
  let order,
    cookie,
    reservation,
    user,
    count = 0,
    id = providerId();
  user = await newUser();
  const scheduleId = await schedule();
  reservation = first(await call('sp_reservation_hold', [user, scheduleId]));
  const body = {
    reservationId: reservation.id,
    tokenId: 'token123456789',
    deviceSessionId: 'b'.repeat(32),
  };
  await httpFixture(async (http) => {
    cookie = await http.login(user);
    http.service.provider = {
      ready() {},
      async createCharge() {
        count++;
        throw new OpenpayError('connection_uncertain');
      },
      async findCharge() {
        return null;
      },
    };
    const firstTry = await http.request('/payments', { method: 'POST', cookie, body });
    assert.equal(firstTry.status, 201);
    assert.equal(firstTry.data.payment.status, 'processing');
    order = firstTry.data.payment.order_id;
  });
  // Simula reiniciar Moleculer: la protección sigue en MySQL.
  await httpFixture(async (http) => {
    http.service.provider = {
      ready() {},
      async createCharge() {
        count++;
      },
      async findCharge(orderId) {
        return chargeData(orderId, id);
      },
    };
    const replay = await http.request('/payments', { method: 'POST', cookie, body });
    assert.equal(replay.data.payment.order_id, order);
    assert.equal(count, 1);
    const refreshed = await http.request(`/payments/${order}/refresh`, {
      method: 'POST',
      cookie,
      body: {},
    });
    assert.equal(refreshed.data.payment.status, 'paid');
    assert.equal(count, 1);
  });
});

test('HTTP: webhook autenticado consulta a Openpay, ignora el estado recibido y tolera repeticiones', async () => {
  const saved = { user: config.openpay.webhookUser, password: config.openpay.webhookPassword };
  config.openpay.webhookUser = 'sandbox-tests';
  config.openpay.webhookPassword = randomBytes(24).toString('hex');
  const authorization = `Basic ${Buffer.from(`${config.openpay.webhookUser}:${config.openpay.webhookPassword}`).toString('base64')}`;
  try {
    await httpFixture(async ({ request, service, login }) => {
      assert.equal((await request('/webhooks/openpay', { origin: null })).status, 401);
      assert.equal(
        (await request('/webhooks/openpay', { origin: null, authorization })).status,
        200,
      );
      assert.equal(
        (
          await request('/webhooks/openpay', {
            method: 'POST',
            origin: null,
            authorization,
            body: {},
          })
        ).status,
        200,
      );
      const item = await held(),
        id = providerId();
      let status = 'in_progress',
        count = 0;
      service.provider = {
        async getCharge(requested) {
          assert.equal(requested, id);
          count++;
          return chargeData(item.order, id, status);
        },
      };
      const event = {
        type: 'charge.succeeded',
        transaction: { id, status: 'completed', order_id: 'foreign', amount: 0.01 },
      };
      const send = (auth = authorization) =>
        request('/webhooks/openpay', {
          method: 'POST',
          origin: null,
          authorization: auth,
          body: event,
        });
      assert.equal((await send('Basic forged')).status, 401);
      assert.equal(count, 0);
      assert.equal((await send()).status, 200);
      assert.equal(first(await call('sp_payment_get', [item.user, item.order])).status, 'pending');
      status = 'completed';
      assert.equal((await send()).status, 200);
      assert.equal((await send()).status, 200);
      assert.equal(first(await call('sp_payment_get', [item.user, item.order])).status, 'paid');
      const verification = await request('/webhooks/openpay', {
        method: 'POST',
        origin: null,
        authorization,
        body: {
          type: 'verification',
          verification_code: 'sandbox-code-123',
          transaction: null,
          event_date: null,
        },
      });
      assert.equal(verification.status, 200);
      assert.deepEqual(verification.data, { received: true });
      const legacyVerification = await request('/webhooks/openpay', {
        method: 'POST',
        origin: null,
        authorization,
        contentType: null,
        body: { verification_code: 'sandbox-code-123', transaction: null },
      });
      assert.equal(legacyVerification.status, 200);
      for (const transaction of [null, undefined]) {
        assert.equal(
          (
            await request('/webhooks/openpay', {
              method: 'POST',
              origin: null,
              authorization,
              body: { type: 'charge.succeeded', transaction },
            })
          ).status,
          422,
        );
      }
      assert.equal((await request('/admin/payments-webhook-verification')).status, 401);
      const adminCookie = await login(actor);
      assert.equal(
        (await request('/admin/payments-webhook-verification', { cookie: adminCookie })).data
          .verification.code,
        'sandbox-code-123',
      );
    });
  } finally {
    config.openpay.webhookUser = saved.user;
    config.openpay.webhookPassword = saved.password;
  }
});

test('Reasignar conserva el historial, el precio y el motivo; veinte repeticiones crean una inscripción', async () => {
  const item = await reviewed(),
    target = await schedule(1),
    reason = 'Cambio acordado con María José ✨';
  const results = await Promise.all(
    Array.from({ length: 20 }, () =>
      concurrent('sp_payment_reassign', [actor, item.order, target, reason]),
    ),
  );
  const payments = results.map(first),
    payment = payments[0];
  assert.ok(
    payments.every(
      (row) => row.status === 'paid' && row.target_reservation_id === payment.target_reservation_id,
    ),
  );
  assert.equal(payment.schedule_id, target);
  assert.equal(payment.original_schedule_id, item.schedule);
  assert.equal(payment.resolution_reason, reason);
  assert.equal(payment.resolution_actor_id, actor);
  const [[original]] = await admin.execute('SELECT * FROM reservations WHERE id = ?', [
    item.reservation,
  ]);
  const [[assigned]] = await admin.execute('SELECT * FROM reservations WHERE id = ?', [
    payment.target_reservation_id,
  ]);
  assert.equal(original.status, 'cancelled');
  assert.equal(original.schedule_id, item.schedule);
  assert.equal(assigned.status, 'confirmed');
  assert.equal(assigned.price_snapshot, original.price_snapshot);
  const [[audit]] = await admin.execute(
    "SELECT COUNT(*) AS total FROM audit_logs WHERE entity_id = ? AND action = 'payment.reassigned'",
    [item.payment.id],
  );
  assert.equal(audit.total, 1);
  assert.equal(
    first(await apply(item.order, { id: item.provider, status: 'in_progress' })).status,
    'paid',
  );
  await assert.rejects(
    () => call('sp_refund_begin', [actor, item.order, reason]),
    (error) => error.sqlMessage === 'RESOLUTION_EXISTS',
  );
  await assert.rejects(
    () => call('sp_payment_reassign', [actor, item.order, target, 'Otro motivo']),
    (error) => error.sqlMessage === 'RESOLUTION_EXISTS',
  );
});

test('Veinte revisiones compiten por tres lugares sin exceder el cupo', async () => {
  const items = [];
  for (let i = 0; i < 20; i++) items.push(await reviewed());
  const target = await schedule(3);
  const results = await Promise.allSettled(
    items.map((item) =>
      concurrent('sp_payment_reassign', [actor, item.order, target, 'Nuevo grupo acordado.']),
    ),
  );
  assert.equal(results.filter((row) => row.status === 'fulfilled').length, 3);
  assert.ok(
    results
      .filter((row) => row.status === 'rejected')
      .every((row) => row.reason.sqlMessage === 'NO_SEATS'),
  );
  const [[count]] = await admin.execute(
    "SELECT COUNT(*) AS total FROM reservations WHERE schedule_id = ? AND status = 'confirmed'",
    [target],
  );
  assert.equal(count.total, 3);
});

test('La reasignación valida curso, fecha, disponibilidad, reserva duplicada, motivo y pago verificado', async () => {
  const item = await reviewed(),
    target = await schedule();
  await assert.rejects(
    () => call('sp_payment_reassign', [item.user, item.order, target, 'Cambio.']),
    (error) => error.sqlMessage === 'FORBIDDEN',
  );
  for (const reason of ['', '   ', '\t\n'])
    await assert.rejects(
      () => call('sp_payment_reassign', [actor, item.order, target, reason]),
      (error) => error.sqlMessage === 'VALIDATION',
    );
  await assert.rejects(
    () => call('sp_payment_reassign', [actor, item.order, item.schedule, 'Cambio.']),
    (error) => error.sqlMessage === 'RESOLUTION_COURSE',
  );
  await admin.execute("UPDATE course_schedules SET status='inactive' WHERE id=?", [target]);
  await assert.rejects(
    () => call('sp_payment_reassign', [actor, item.order, target, 'Cambio.']),
    (error) => error.sqlMessage === 'SCHEDULE_INACTIVE',
  );
  await admin.execute(
    "UPDATE course_schedules SET status='active', starts_at=UTC_TIMESTAMP()-INTERVAL 1 HOUR WHERE id=?",
    [target],
  );
  await assert.rejects(
    () => call('sp_payment_reassign', [actor, item.order, target, 'Cambio.']),
    (error) => error.sqlMessage === 'SCHEDULE_PAST',
  );
  const otherCourse = first(
    await call('sp_course_save', [
      actor,
      null,
      `different-${++serial}`,
      'Otro curso',
      'Práctica.',
      'Contenido.',
      '10.00',
      'beginner',
      'published',
    ]),
  ).id;
  await admin.execute('UPDATE course_schedules SET course_id=? WHERE id=?', [otherCourse, target]);
  await assert.rejects(
    () => call('sp_payment_reassign', [actor, item.order, target, 'Cambio.']),
    (error) => error.sqlMessage === 'RESOLUTION_COURSE',
  );
  const occupied = await schedule();
  await call('sp_reservation_hold', [item.user, occupied]);
  await assert.rejects(
    () => call('sp_payment_reassign', [actor, item.order, occupied, 'Cambio.']),
    (error) => error.sqlMessage === 'TARGET_ALREADY_RESERVED',
  );
  const mismatch = await reviewed({ amount: '1.00' });
  await assert.rejects(
    async () => call('sp_payment_reassign', [actor, mismatch.order, await schedule(), 'Cambio.']),
    (error) => error.sqlMessage === 'PAYMENT_NOT_VERIFIED',
  );
  await admin.execute(
    'UPDATE payment_orders SET verified_at=UTC_TIMESTAMP()-INTERVAL 2 MINUTE WHERE order_id=?',
    [item.order],
  );
  await assert.rejects(
    async () => call('sp_payment_reassign', [actor, item.order, await schedule(), 'Cambio.']),
    (error) => error.sqlMessage === 'PAYMENT_NOT_VERIFIED',
  );
});

test('La selección pagina solo horarios disponibles del curso y excluye los ya reservados', async () => {
  const item = await reviewed(),
    target = await schedule();
  await call('sp_reservation_hold', [item.user, target]);
  const sets = await call('sp_resolution_schedules', [actor, item.order, 1, 2]);
  assert.ok(sets[0].length <= 2);
  assert.ok(
    sets[0].every((row) => row.id !== target && row.id !== item.schedule && row.available > 0),
  );
  await assert.rejects(
    () => call('sp_resolution_schedules', [actor, item.order, 1, 50000]),
    (error) => error.sqlMessage === 'VALIDATION',
  );
  await assert.rejects(
    () => call('sp_resolution_schedules', [item.user, item.order, 1, 20]),
    (error) => error.sqlMessage === 'FORBIDDEN',
  );
});

test('Solo un superadministrador inicia una devolución y veinte solicitudes reclaman una sola operación', async () => {
  const item = await reviewed({ amount: '1.25', currency: 'USD' }),
    reason = "Devolución a José ✨ '; DROP TABLE users; --";
  const manager = await newUser('manager');
  await admin.execute("UPDATE users SET role='admin' WHERE id=?", [manager]);
  await assert.rejects(
    () => call('sp_refund_begin', [manager, item.order, reason]),
    (error) => error.sqlMessage === 'FORBIDDEN',
  );
  const results = await Promise.all(
    Array.from({ length: 20 }, () => concurrent('sp_refund_begin', [actor, item.order, reason])),
  );
  assert.equal(results.map(first).filter((row) => row.created).length, 1);
  const operation = first(results[0]);
  assert.equal(operation.resolution_amount, '1.25');
  assert.equal(operation.resolution_currency, 'USD');
  assert.equal(operation.resolution_reason, reason);
  assert.equal(
    first(await call('sp_payment_get', [item.user, item.order])).resolution_reason,
    reason,
  );
  await assert.rejects(
    async () => call('sp_payment_reassign', [actor, item.order, await schedule(), reason]),
    (error) => error.sqlMessage === 'RESOLUTION_EXISTS',
  );
  const [[count]] = await admin.execute('SELECT COUNT(*) AS total FROM users');
  assert.ok(count.total > 0);
});

test('Devoluciones repetidas liberan el apartado una vez y el estado reembolsado no retrocede', async () => {
  const item = await reviewed();
  await call('sp_refund_begin', [actor, item.order, 'Devolución total acordada.']);
  const id = providerId(),
    params = [item.order, item.provider, id, item.amount, item.currency];
  const results = await Promise.all(
    Array.from({ length: 20 }, () => concurrent('sp_refund_apply', params)),
  );
  assert.ok(
    results
      .map(first)
      .every((row) => row.status === 'refunded' && row.resolution_status === 'completed'),
  );
  const [[audit]] = await admin.execute(
    "SELECT COUNT(*) AS total FROM audit_logs WHERE entity_id=? AND action='refund.completed'",
    [item.payment.id],
  );
  assert.equal(audit.total, 1);
  assert.equal(
    first(await apply(item.order, { id: item.provider, status: 'completed' })).status,
    'refunded',
  );
  const list = await call('sp_payments_admin', [actor, 'refunded', '', 1, 100]);
  assert.ok(list[0].some((row) => row.order_id === item.order));
  await assert.rejects(
    () =>
      call('sp_refund_apply', [
        item.order,
        item.provider,
        providerId(),
        item.amount,
        item.currency,
      ]),
    (error) => error.sqlMessage === 'PAYMENT_ID_MISMATCH',
  );
});

test('Un importe parcial, otra moneda o un cargo ajeno no completan el reembolso', async () => {
  const item = await reviewed();
  await call('sp_refund_begin', [actor, item.order, 'Devolución total.']);
  for (const [id, amount, currency] of [
    [item.provider, '1.00', 'MXN'],
    [item.provider, item.amount, 'USD'],
    [providerId(), item.amount, 'MXN'],
  ]) {
    await assert.rejects(() =>
      call('sp_refund_apply', [item.order, id, providerId(), amount, currency]),
    );
  }
  const payment = first(await call('sp_payment_get', [item.user, item.order]));
  assert.equal(payment.status, 'review');
  assert.equal(payment.resolution_status, 'processing');
});

test('Reasignar y devolver simultáneamente solo permite una resolución', async () => {
  const item = await reviewed(),
    target = await schedule();
  const results = await Promise.allSettled([
    concurrent('sp_payment_reassign', [actor, item.order, target, 'Cambio acordado.']),
    concurrent('sp_refund_begin', [actor, item.order, 'Devolución acordada.']),
  ]);
  assert.equal(results.filter((row) => row.status === 'fulfilled').length, 1);
  assert.equal(
    results.find((row) => row.status === 'rejected').reason.sqlMessage,
    'RESOLUTION_EXISTS',
  );
});

function refundedCharge(item, refundId = providerId()) {
  return {
    ...chargeData(item.order, item.provider),
    amount: Number(item.amount),
    currency: item.currency,
    refund: {
      id: refundId,
      amount: Number(item.amount),
      currency: item.currency,
      status: 'completed',
      method: 'card',
      operation_type: 'out',
      transaction_type: 'refund',
    },
  };
}

test('HTTP: un único reembolso total, permisos, motivo, confirmación y protección contra manipulación', async () => {
  const item = await reviewed();
  let posts = 0;
  const refund = refundedCharge(item);
  await httpFixture(async ({ request, login, service }) => {
    const cookie = await login(actor),
      studentCookie = await login(item.user),
      path = `/admin/payments/${item.order}/refund`,
      body = { reason: 'Solicitud de María José ✨', confirm: true };
    service.provider = {
      ready() {},
      async getCharge() {
        return chargeData(item.order, item.provider);
      },
      async refundCharge(id, amount, reason) {
        posts++;
        assert.equal(id, item.provider);
        assert.equal(amount, item.amount);
        assert.equal(reason, body.reason);
        return refund;
      },
    };
    assert.equal(
      (await request(path, { method: 'POST', cookie: studentCookie, body })).status,
      403,
    );
    assert.equal(
      (await request(path, { method: 'POST', cookie, body: { ...body, amount: 1 } })).status,
      422,
    );
    assert.equal(
      (await request(path, { method: 'POST', cookie, body: { ...body, confirm: false } })).status,
      422,
    );
    assert.equal(
      (await request(path, { method: 'POST', cookie, body: { ...body, reason: '  ' } })).status,
      422,
    );
    assert.equal(
      (await request(path, { method: 'POST', cookie, body, origin: 'https://evil.example' }))
        .status,
      403,
    );
    const results = await Promise.all(
      Array.from({ length: 8 }, () => request(path, { method: 'POST', cookie, body })),
    );
    assert.equal(posts, 1);
    assert.ok(results.every((row) => row.status === 200));
    const result = await request(`/payments/${item.order}`, { cookie: studentCookie });
    assert.equal(result.data.payment.status, 'refunded');
    assert.equal(result.data.payment.resolution_reason, body.reason);
  });
});

test('HTTP: el reembolso incierto sobrevive al reinicio y se concilia sin un segundo POST', async () => {
  const item = await reviewed(),
    body = { reason: 'Devolución total de prueba.', confirm: true };
  let posts = 0;
  await httpFixture(async ({ request, login, service }) => {
    const cookie = await login(actor);
    service.provider = {
      ready() {},
      async getCharge() {
        return chargeData(item.order, item.provider);
      },
      async refundCharge() {
        posts++;
        throw new OpenpayError('connection_uncertain');
      },
    };
    const result = await request(`/admin/payments/${item.order}/refund`, {
      method: 'POST',
      cookie,
      body,
    });
    assert.equal(result.status, 200);
    assert.equal(result.data.payment.resolution_status, 'processing');
    assert.equal(posts, 1);
  });
  await httpFixture(async ({ request, login, service }) => {
    const cookie = await login(actor),
      refund = refundedCharge(item);
    service.provider = {
      ready() {},
      async getCharge() {
        return refund;
      },
      async refundCharge() {
        posts++;
        return refund;
      },
    };
    await request(`/admin/payments/${item.order}/refund`, { method: 'POST', cookie, body });
    assert.equal(posts, 1);
    const result = await request(`/payments/${item.order}/refresh`, {
      method: 'POST',
      cookie,
      body: {},
    });
    assert.equal(result.data.payment.status, 'refunded');
    assert.equal(posts, 1);
  });
});

test('HTTP: un administrador reasigna con verificación del proveedor y recibe la misma resolución al repetir', async () => {
  const item = await reviewed(),
    target = await schedule(),
    manager = await newUser('manager');
  await admin.execute("UPDATE users SET role='admin' WHERE id=?", [manager]);
  await httpFixture(async ({ request, login, service }) => {
    service.provider = {
      ready() {},
      async getCharge() {
        return chargeData(item.order, item.provider);
      },
    };
    const cookie = await login(manager),
      body = { scheduleId: target, reason: 'Horario acordado con el alumno.' },
      url = `/admin/payments/${item.order}/reassign`;
    assert.equal(
      (await request(url, { method: 'POST', cookie, body: { ...body, actorId: actor } })).status,
      422,
    );
    await admin.execute('UPDATE users SET active=FALSE WHERE id=?', [item.user]);
    const inactive = await request(url, { method: 'POST', cookie, body });
    assert.equal(inactive.status, 409);
    assert.equal(inactive.data.type, 'STUDENT_INACTIVE');
    assert.equal((await request('/auth/me', { cookie })).data.user.id, manager);
    await admin.execute('UPDATE users SET active=TRUE WHERE id=?', [item.user]);
    const firstTry = await request(url, { method: 'POST', cookie, body });
    assert.equal(firstTry.status, 200);
    assert.equal(firstTry.data.payment.status, 'paid');
    const replay = await request(url, { method: 'POST', cookie, body });
    assert.equal(
      replay.data.payment.target_reservation_id,
      firstTry.data.payment.target_reservation_id,
    );
    const own = await request(`/payments/${item.order}`, { cookie: await login(item.user) });
    assert.equal(own.data.payment.schedule_id, target);
    assert.equal(
      (
        await request(`/admin/payments/${item.order}/refund`, {
          method: 'POST',
          cookie,
          body: { reason: 'Cambio.', confirm: true },
        })
      ).status,
      403,
    );
  });
});

test('HTTP: un webhook no puede inventar la devolución; solo la evidencia de Openpay cierra el intento', async () => {
  const saved = { user: config.openpay.webhookUser, password: config.openpay.webhookPassword };
  config.openpay.webhookUser = 'refund-tests';
  config.openpay.webhookPassword = randomBytes(24).toString('hex');
  const authorization = `Basic ${Buffer.from(`${config.openpay.webhookUser}:${config.openpay.webhookPassword}`).toString('base64')}`;
  try {
    await httpFixture(async ({ request, service }) => {
      const item = await reviewed();
      await call('sp_refund_begin', [actor, item.order, 'Devolución acordada.']);
      let evidence = chargeData(item.order, item.provider);
      service.provider = {
        async getCharge() {
          return evidence;
        },
      };
      const event = {
        type: 'charge.refunded',
        transaction: {
          id: item.provider,
          status: 'refunded',
          refund: { amount: 1299.99, status: 'completed' },
        },
      };
      const send = () =>
        request('/webhooks/openpay', { method: 'POST', origin: null, authorization, body: event });
      assert.equal((await send()).status, 200);
      assert.equal(first(await call('sp_payment_get', [item.user, item.order])).status, 'review');
      evidence = refundedCharge(item);
      assert.equal((await send()).status, 200);
      assert.equal((await send()).status, 200);
      assert.equal(first(await call('sp_payment_get', [item.user, item.order])).status, 'refunded');
    });
  } finally {
    config.openpay.webhookUser = saved.user;
    config.openpay.webhookPassword = saved.password;
  }
});

test('HTTP: una devolución ya realizada se concilia sin enviar otro POST a Openpay', async () => {
  const item = await reviewed();
  let posts = 0;
  await httpFixture(async ({ request, login, service }) => {
    const evidence = refundedCharge(item);
    service.provider = {
      ready() {},
      async getCharge() {
        return evidence;
      },
      async refundCharge() {
        posts++;
        return evidence;
      },
    };
    const result = await request(`/admin/payments/${item.order}/refund`, {
      method: 'POST',
      cookie: await login(actor),
      body: { reason: 'Conciliación de devolución ya aplicada.', confirm: true },
    });
    assert.equal(result.status, 200);
    assert.equal(result.data.payment.status, 'refunded');
    assert.equal(result.data.payment.provider_refund_id, evidence.refund.id);
    assert.equal(posts, 0);
  });
});

async function heldMethod(method = 'store', slot = null) {
  const user = await newUser(),
    scheduleId = slot || (await schedule(10));
  const reservation = first(await call('sp_reservation_hold', [user, scheduleId])).id;
  const payment = first(
    await call('sp_payment_method_begin', [user, reservation, orderId(), method, 1, 'NONE']),
  );
  return { user, reservation, order: payment.order_id, payment, schedule: scheduleId };
}

test('Los métodos reutilizan una sola referencia concurrente y no cambian método, plazo ni apartado', async () => {
  const user = await newUser(),
    slot = await schedule(10),
    reservation = first(await call('sp_reservation_hold', [user, slot])).id;
  const values = await Promise.all(
    Array.from({ length: 20 }, () =>
      concurrent('sp_payment_method_begin', [user, reservation, orderId(), 'store', 1, 'NONE']),
    ),
  );
  const rows = values.map(first);
  assert.equal(new Set(rows.map((row) => row.id)).size, 1);
  assert.equal(rows.filter((row) => row.created).length, 1);
  const row = rows[0];
  assert.equal(row.payment_method, 'store');
  const [[expiry]] = await admin.execute(
    'SELECT TIMESTAMPDIFF(SECOND,UTC_TIMESTAMP(),reference_expires_at) AS seconds FROM payment_orders WHERE id=?',
    [row.id],
  );
  assert.ok(expiry.seconds > 86380 && expiry.seconds <= 86400);
  const checkout = first(await call('sp_payment_checkout', [user, reservation]));
  assert.equal(checkout.order_id, row.order_id);
  assert.ok(
    new Date(checkout.expires_at.replace(' ', 'T') + 'Z').getTime() <
      new Date(row.reference_expires_at.replace(' ', 'T') + 'Z').getTime(),
  );
  await assert.rejects(
    () =>
      call('sp_payment_method_begin', [user, reservation, orderId(), 'bank_account', 1, 'NONE']),
    (error) => error.sqlMessage === 'PAYMENT_METHOD_LOCKED',
  );
  for (const [method, count, points] of [
    ['store', 3, 'NONE'],
    ['bank_account', 1, 'MIXED'],
    ['kueski', 1, 'NONE'],
  ])
    await assert.rejects(
      () => call('sp_payment_method_begin', [user, reservation, orderId(), method, count, points]),
      (error) => error.sqlMessage === 'VALIDATION',
    );
});

test('Paynet y SPEI guardan instrucciones autorizadas, conservan UTF-8 y no ejecutan SQL ni conceden acceso pendiente', async () => {
  for (const method of ['store', 'bank_account']) {
    const item = await heldMethod(method),
      provider = providerId();
    await call('sp_payment_apply', [
      item.order,
      provider,
      '1299.99',
      'MXN',
      'in_progress',
      null,
      null,
      null,
    ]);
    const reference = 'REF123456',
      barcode = method === 'store' ? 'https://sandbox-api.openpay.mx/barcode/REF123456' : null,
      clabe = method === 'bank_account' ? '012914002014112176' : null;
    const bank = "Banco de prueba ✨ '; DROP TABLE users; --";
    await call('sp_payment_instructions', [
      item.order,
      provider,
      method,
      reference,
      barcode,
      clabe,
      bank,
    ]);
    const data = first(await call('sp_payment_get', [item.user, item.order]));
    assert.equal(data.status, 'pending');
    assert.equal(data.payment_reference, reference);
    assert.equal(data.payment_bank, bank);
    assert.equal((await call('sp_learning_mine', [item.user, '', 1, 20]))[1][0].total, 0);
    await assert.rejects(
      () =>
        call('sp_payment_instructions', [
          item.order,
          providerId(),
          method,
          reference,
          barcode,
          clabe,
          bank,
        ]),
      (error) => error.sqlMessage === 'PAYMENT_ID_MISMATCH',
    );
    await assert.rejects(
      () =>
        call('sp_payment_instructions', [
          item.order,
          provider,
          method,
          "';DROP TABLE users;--",
          barcode,
          clabe,
          bank,
        ]),
      (error) => error.sqlMessage === 'VALIDATION',
    );
    await assert.rejects(
      () => call('sp_refund_begin', [actor, item.order, 'Prueba de devolución']),
      (error) => error.sqlMessage === 'CARD_REFUND_ONLY',
    );
    await expire(item.reservation);
    await call('sp_payment_apply', [
      item.order,
      provider,
      '1299.99',
      'MXN',
      'completed',
      null,
      null,
      null,
    ]);
    assert.equal(first(await call('sp_payment_get', [item.user, item.order])).status, 'paid');
    assert.equal((await call('sp_learning_mine', [item.user, '', 1, 20]))[1][0].total, 1);
  }
});

test('Un pago no confirmado no ocupa cupo indefinidamente y el vencimiento permite conciliar un pago tardío sin duplicarlo', async () => {
  const item = await heldMethod('bank_account'),
    provider = providerId();
  await call('sp_payment_apply', [
    item.order,
    provider,
    '1299.99',
    'MXN',
    'in_progress',
    null,
    null,
    null,
  ]);
  await expire(item.reservation);
  await call('sp_payment_apply', [
    item.order,
    provider,
    '1299.99',
    'MXN',
    'expired',
    null,
    null,
    null,
  ]);
  assert.equal(first(await call('sp_payment_get', [item.user, item.order])).status, 'failed');
  await call('sp_payment_apply', [
    item.order,
    provider,
    '1299.99',
    'MXN',
    'completed',
    null,
    null,
    null,
  ]);
  assert.equal(first(await call('sp_payment_get', [item.user, item.order])).status, 'paid');
  await call('sp_payment_apply', [
    item.order,
    provider,
    '1299.99',
    'MXN',
    'expired',
    null,
    null,
    null,
  ]);
  assert.equal(first(await call('sp_payment_get', [item.user, item.order])).status, 'paid');
});

test('La devolución externa exige verificación, responsable y evidencia, conserva el historial y es idempotente', async () => {
  const item = await heldMethod('store'),
    provider = providerId();
  await call('sp_reservation_cancel', [item.user, item.reservation]);
  await call('sp_payment_apply', [
    item.order,
    provider,
    '1299.99',
    'MXN',
    'completed',
    null,
    null,
    null,
  ]);
  const args = [
    actor,
    item.order,
    'Devolución total recibida por el alumno.',
    'FOLIO-EXTERNO-2026',
  ];
  await assert.rejects(
    () => call('sp_external_refund_complete', args),
    (error) => error.sqlMessage === 'PAYMENT_NOT_VERIFIED',
  );
  await call('sp_payment_verify', [item.order, provider, '1299.99', 'MXN', 'completed', false]);
  await assert.rejects(
    () => call('sp_external_refund_complete', [item.user, ...args.slice(1)]),
    (error) => error.sqlMessage === 'FORBIDDEN',
  );
  await assert.rejects(
    () => call('sp_external_refund_complete', [...args.slice(0, 3), '']),
    (error) => error.sqlMessage === 'VALIDATION',
  );
  const completed = await Promise.all(
    Array.from({ length: 10 }, () => concurrent('sp_external_refund_complete', args)),
  );
  assert.ok(completed.every((value) => first(value).status === 'refunded'));
  const saved = first(completed[0]);
  assert.equal(saved.resolution_kind, 'external_refund');
  assert.equal(saved.evidence_reference, args[3]);
  assert.equal(saved.provider_has_refund, 0);
  await assert.rejects(
    () => call('sp_external_refund_complete', [...args.slice(0, 3), 'OTRO-FOLIO']),
    (error) => error.sqlMessage === 'RESOLUTION_EXISTS',
  );
  await call('sp_payment_apply', [
    item.order,
    provider,
    '1299.99',
    'MXN',
    'completed',
    null,
    null,
    null,
  ]);
  assert.equal(first(await call('sp_payment_get', [item.user, item.order])).status, 'refunded');
  const [[count]] = await admin.execute(
    "SELECT COUNT(*) AS total FROM audit_logs WHERE entity_id=? AND action='refund.external_recorded'",
    [saved.id],
  );
  assert.equal(count.total, 1);
});

test('HTTP: emitir y recargar referencias no repite el POST al proveedor ni acepta cambiar el método', async () => {
  await httpFixture(async ({ request, login, service }) => {
    const user = await newUser(),
      reservation = first(await call('sp_reservation_hold', [user, await schedule(10)])).id,
      cookie = await login(user);
    let calls = 0,
      charge;
    service.provider = {
      ready() {},
      async createCharge(body) {
        calls++;
        assert.equal(body.method, 'store');
        assert.equal(body.source_id, undefined);
        assert.match(body.due_date, /Z$/);
        charge = {
          ...chargeData(body.order_id, providerId(), 'in_progress'),
          method: 'store',
          card: undefined,
          payment_method: {
            reference: 'REF-HTTP',
            barcode_url: 'https://sandbox-api.openpay.mx/barcode/REF-HTTP',
          },
        };
        return charge;
      },
      async getCharge() {
        return charge;
      },
    };
    const created = await request('/payments', {
      method: 'POST',
      cookie,
      body: { reservationId: reservation, method: 'store' },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.payment.payment_reference, 'REF-HTTP');
    const repeated = await request('/payments', {
      method: 'POST',
      cookie,
      body: { reservationId: reservation, method: 'store' },
    });
    assert.equal(repeated.status, 200);
    assert.equal(calls, 1);
    assert.equal(
      (
        await request('/payments', {
          method: 'POST',
          cookie,
          body: { reservationId: reservation, method: 'bank_account' },
        })
      ).status,
      409,
    );
    const refreshed = await request('/payments/' + created.data.payment.order_id + '/refresh', {
      method: 'POST',
      cookie,
      body: {},
    });
    assert.equal(refreshed.status, 200);
    assert.equal(calls, 1);
    assert.equal(
      (
        await request('/payments', {
          method: 'POST',
          cookie,
          body: { reservationId: reservation, method: 'store', amount: 1 },
        })
      ).status,
      422,
    );
  });
});

test('HTTP: las opciones de tarjeta usan metadatos de Openpay y no exponen PAN ni permiten suplantar crédito', async () => {
  await httpFixture(async ({ request, login, service }) => {
    const user = await newUser(),
      reservation = first(await call('sp_reservation_hold', [user, await schedule(10)])).id,
      cookie = await login(user);
    service.provider = {
      ready() {},
      async getToken() {
        return { card: { brand: 'visa', type: 'debit', card_number: '411111XXXXXX1111' } };
      },
    };
    const body = { reservationId: reservation, tokenId: 'tok1234567890' };
    assert.equal((await request('/payments/card-options', { method: 'POST', body })).status, 401);
    const options = await request('/payments/card-options', { method: 'POST', body, cookie });
    assert.equal(options.status, 200);
    assert.deepEqual(options.data.card.installments, []);
    assert.equal(options.data.card.type, 'debit');
    assert.ok(!JSON.stringify(options.data).includes('XXXXXX'));
    assert.equal(
      (
        await request('/payments/card-options', {
          method: 'POST',
          body: { ...body, type: 'credit' },
          cookie,
        })
      ).status,
      422,
    );
    assert.equal(
      (
        await request('/payments', {
          method: 'POST',
          cookie,
          body: { ...body, method: 'card', deviceSessionId: 'a'.repeat(32), installments: 18 },
        })
      ).status,
      422,
    );
    assert.equal(first(await call('sp_payment_checkout', [user, reservation])).order_id, null);
  });
});

test('HTTP: el servidor confirma crédito y envía un único plazo MSI de 18; los puntos se consultan y no se confían al cliente', async () => {
  await httpFixture(async ({ request, login, service }) => {
    const user = await newUser(),
      reservation = first(await call('sp_reservation_hold', [user, await schedule(10)])).id,
      cookie = await login(user);
    let sent, charge;
    service.provider = {
      ready() {},
      async getToken() {
        return { card: { brand: 'visa', type: 'credit', card_number: '424242XXXXXX4242' } };
      },
      async getTokenPoints() {
        return [];
      },
      async createCharge(body) {
        sent = body;
        charge = { ...chargeData(body.order_id, providerId()), payment_plan: { payments: 18 } };
        return charge;
      },
    };
    const body = { reservationId: reservation, tokenId: 'tok1234567890' };
    const response = await request('/payments/card-options', { method: 'POST', cookie, body });
    assert.equal(response.status, 200);
    assert.ok(response.data.card.installments.includes(18));
    const payment = await request('/payments', {
      method: 'POST',
      cookie,
      body: { ...body, deviceSessionId: 'a'.repeat(32), installments: 18 },
    });
    assert.equal(payment.status, 201);
    assert.equal(payment.data.payment.status, 'paid');
    assert.deepEqual(sent.payment_plan, { payments: 18 });
    assert.equal(sent.payment_plan.payments_type, undefined);
  });
});

test('Los comprobantes con puntos conservan importes y leyenda; una evidencia inválida no confirma el pago', async () => {
  await httpFixture(async ({ request, login, service }) => {
    const user = await newUser(),
      reservation = first(await call('sp_reservation_hold', [user, await schedule(10)])).id,
      cookie = await login(user);
    service.provider = {
      ready() {},
      async getToken() {
        return { card: { brand: 'visa', type: 'credit', card_number: '424242XXXXXX4242' } };
      },
      async getTokenPoints() {
        return [{ points_type: 'BBVA', remaining_mxn: '2000.00' }];
      },
      async createCharge(body) {
        assert.equal(body.use_card_points, 'MIXED');
        return {
          ...chargeData(body.order_id, providerId()),
          card_points: { used: 100, amount: 50, caption: 'Confirmación de puntos ✨' },
        };
      },
    };
    const body = { reservationId: reservation, tokenId: 'tok1234567890' };
    const options = await request('/payments/card-options', { method: 'POST', cookie, body });
    assert.equal(options.data.card.points_full_payment, true);
    const result = await request('/payments', {
      method: 'POST',
      cookie,
      body: { ...body, deviceSessionId: 'a'.repeat(32), points: 'MIXED' },
    });
    assert.equal(result.status, 201);
    assert.equal(result.data.payment.status, 'paid');
    assert.equal(result.data.payment.points_used, 100);
    assert.equal(result.data.payment.points_caption, 'Confirmación de puntos ✨');
    await assert.rejects(
      () =>
        call('sp_payment_points', [
          result.data.payment.order_id,
          result.data.payment.provider_id,
          100,
          '9999.99',
          'Falso',
        ]),
      (error) => error.sqlMessage === 'VALIDATION',
    );
  });
});

let offlineLesson;
async function offlineFlow(method, steps, options = {}) {
  const simulator = await openpayHttpSimulator();
  simulator.control.loseNextCreationResponse = options.loseResponse || false;
  const saved = { user: config.openpay.webhookUser, password: config.openpay.webhookPassword };
  config.openpay.webhookUser = 'offline-tests';
  config.openpay.webhookPassword = randomBytes(24).toString('hex');
  const authorization = `Basic ${Buffer.from(`${config.openpay.webhookUser}:${config.openpay.webhookPassword}`).toString('base64')}`;
  let cookie, payment;
  try {
    if (!offlineLesson) {
      const module = first(
        await call('sp_learning_module_save', [
          actor,
          null,
          course,
          'Pagos y acceso ✨',
          1,
          'published',
        ]),
      );
      offlineLesson = first(
        await call('sp_learning_lesson_save', [
          actor,
          null,
          module.id,
          'Tu primera lección',
          1,
          'Practica tu presentación en inglés. Escribe tres frases y léelas en voz alta. ✨',
          null,
          'published',
        ]),
      ).id;
    }
    const user = await newUser('offline'),
      slot = await schedule(1);
    const reservation = first(await call('sp_reservation_hold', [user, slot])).id;
    for (const run of Array.isArray(steps) ? steps : [steps]) {
      await httpFixture(async ({ request, login, service }) => {
        service.provider = simulator.client;
        cookie ||= await login(user);
        if (!payment) {
          const response = await request('/payments', {
            method: 'POST',
            cookie,
            body: { reservationId: reservation, method },
          });
          assert.equal(response.status, 201);
          payment = response.data.payment;
          assert.equal(payment.status, 'pending');
          assert.equal(payment.payment_method, method);
          assert.equal(payment.amount, '1299.99');
        }
        const notify = (
          id = payment.provider_id,
          auth = authorization,
          type = 'charge.succeeded',
        ) =>
          request('/webhooks/openpay', {
            method: 'POST',
            origin: null,
            authorization: auth,
            body: {
              type,
              transaction: {
                id,
                status: 'completed',
                amount: 0.01,
                currency: 'USD',
                order_id: 'untrusted-order',
              },
            },
          });
        const getPayment = () => request(`/payments/${payment.order_id}`, { cookie });
        const access = () => request(`/learning/lessons/${offlineLesson}`, { cookie });
        const creations = () =>
          simulator.events.filter((event) => event.operation === 'create').length;
        await run({
          request,
          login,
          simulator,
          user,
          slot,
          reservation,
          cookie,
          payment,
          notify,
          getPayment,
          access,
          creations,
        });
      });
    }
    assert.deepEqual(simulator.errors, []);
  } finally {
    config.openpay.webhookUser = saved.user;
    config.openpay.webhookPassword = saved.password;
    await simulator.close();
  }
}

for (const [method, label] of [
  ['store', 'Paynet'],
  ['bank_account', 'SPEI'],
]) {
  test(`${label} HTTP local: autentica el webhook, verifica el proveedor y confirma una sola inscripción y acceso`, async () => {
    await offlineFlow(
      method,
      async ({ request, simulator, cookie, payment, notify, getPayment, access, creations }) => {
        assert.equal((await access()).status, 403);
        assert.equal((await request('/learning/courses', { cookie })).data.total, 0);
        assert.ok(payment.payment_reference);
        if (method === 'store') assert.ok(payment.barcode_url);
        else assert.equal(payment.payment_clabe, '012914002014112176');
        assert.equal((await notify(payment.provider_id, 'Basic forged')).status, 401);
        assert.equal(simulator.events.filter((event) => event.operation === 'get').length, 0);
        // El webhook dice pagado; el proveedor HTTP todavía indica pendiente.
        assert.equal((await notify()).status, 200);
        assert.equal((await getPayment()).data.payment.status, 'pending');
        simulator.set(payment.provider_id, { status: 'completed' });
        const notifications = await Promise.all(Array.from({ length: 20 }, () => notify()));
        assert.ok(notifications.every((response) => response.status === 200));
        assert.equal((await getPayment()).data.payment.status, 'paid');
        assert.equal((await access()).status, 200);
        const learning = await request('/learning/courses', { cookie });
        assert.equal(learning.data.total, 1);
        assert.equal(learning.data.data[0].progress_percent, 0);
        const progress = await request(`/learning/lessons/${offlineLesson}/progress`, {
          method: 'PUT',
          cookie,
          body: { completed: true },
        });
        assert.equal(progress.status, 200);
        assert.equal(progress.data.course.progress_percent, 100);
        assert.equal((await access()).data.lesson.completed, true);
        const [[audit]] = await admin.execute(
          "SELECT COUNT(*) AS total FROM audit_logs WHERE entity_id=? AND entity='payment_orders' AND action='payment.paid'",
          [payment.id],
        );
        assert.equal(audit.total, 1);
        assert.equal(creations(), 1);
      },
    );
  });

  test(`${label} HTTP local: un pago tardío con cupo confirma y un evento atrasado no revierte el acceso`, async () => {
    await offlineFlow(
      method,
      async ({ simulator, reservation, payment, notify, getPayment, access }) => {
        await expire(reservation);
        simulator.set(payment.provider_id, { status: 'expired' });
        assert.equal((await notify()).status, 200);
        assert.equal((await getPayment()).data.payment.status, 'failed');
        assert.equal((await access()).status, 403);
        simulator.set(payment.provider_id, { status: 'completed' });
        assert.equal((await notify()).status, 200);
        assert.equal((await getPayment()).data.payment.status, 'paid');
        simulator.set(payment.provider_id, { status: 'in_progress' });
        assert.equal((await notify()).status, 200);
        assert.equal((await getPayment()).data.payment.status, 'paid');
        assert.equal((await access()).status, 200);
      },
    );
  });

  test(`${label} HTTP local: un pago tardío sin cupo queda en revisión sin desplazar al otro alumno`, async () => {
    await offlineFlow(
      method,
      async ({ simulator, slot, reservation, payment, notify, getPayment, access }) => {
        await expire(reservation);
        const other = await newUser('ocupante');
        const occupied = first(await call('sp_reservation_hold', [other, slot]));
        simulator.set(payment.provider_id, { status: 'completed' });
        assert.equal((await notify()).status, 200);
        const result = (await getPayment()).data.payment;
        assert.equal(result.status, 'review');
        assert.equal(result.reason, 'no_capacity');
        assert.equal(first(await call('sp_payment_checkout', [other, occupied.id])).status, 'held');
        assert.equal((await access()).status, 403);
      },
    );
  });

  test(`${label} HTTP local: dos pagos tardíos compiten por el último lugar sin exceder el cupo`, async () => {
    await offlineFlow(
      method,
      async ({ request, login, simulator, slot, user, reservation, payment, cookie, notify }) => {
        await expire(reservation);
        const other = await newUser('competidor'),
          otherCookie = await login(other);
        const held = first(await call('sp_reservation_hold', [other, slot]));
        const second = await request('/payments', {
          method: 'POST',
          cookie: otherCookie,
          body: { reservationId: held.id, method },
        });
        assert.equal(second.status, 201);
        await expire(held.id);
        simulator.set(payment.provider_id, { status: 'completed' });
        simulator.set(second.data.payment.provider_id, { status: 'completed' });
        const results = await Promise.all([notify(), notify(second.data.payment.provider_id)]);
        assert.ok(results.every((response) => response.status === 200));
        const payments = await Promise.all([
          request(`/payments/${payment.order_id}`, { cookie }),
          request(`/payments/${second.data.payment.order_id}`, { cookie: otherCookie }),
        ]);
        assert.deepEqual(payments.map((response) => response.data.payment.status).sort(), [
          'paid',
          'review',
        ]);
        const [[count]] = await admin.execute(
          "SELECT COUNT(*) AS total FROM reservations WHERE schedule_id=? AND status='confirmed'",
          [slot],
        );
        assert.equal(count.total, 1);
        for (const [index, owner] of [user, other].entries())
          assert.equal(
            (await call('sp_learning_mine', [owner, '', 1, 20]))[1][0].total,
            payments[index].data.payment.status === 'paid' ? 1 : 0,
          );
      },
    );
  });

  for (const [change, reason, description] of [
    ['cancelled', 'reservation_cancelled', 'una reserva cancelada'],
    ['rescheduled', 'schedule_changed', 'un horario reprogramado'],
    ['started', 'schedule_started', 'un horario iniciado'],
  ]) {
    test(`${label} HTTP local: ${description} pasa a revisión aunque haya cupo`, async () => {
      await offlineFlow(
        method,
        async ({ simulator, user, slot, reservation, payment, notify, getPayment, access }) => {
          if (change === 'cancelled') await call('sp_reservation_cancel', [user, reservation]);
          else if (change === 'started')
            await admin.execute(
              'UPDATE course_schedules SET starts_at=UTC_TIMESTAMP()-INTERVAL 1 HOUR WHERE id=?',
              [slot],
            );
          else {
            await expire(reservation);
            const start = new Date(Date.UTC(2090, 0, 1, 12) + ++serial * 60000);
            const end = new Date(start.getTime() + 3600000);
            await call('sp_schedule_save', [
              actor,
              slot,
              course,
              start.toISOString().slice(0, 19).replace('T', ' '),
              end.toISOString().slice(0, 19).replace('T', ' '),
              1,
              'active',
            ]);
          }
          simulator.set(payment.provider_id, { status: 'completed' });
          assert.equal((await notify()).status, 200);
          const result = (await getPayment()).data.payment;
          assert.equal(result.status, 'review');
          assert.equal(result.reason, reason);
          assert.equal((await access()).status, 403);
        },
      );
    });
  }

  test(`${label} HTTP local: diferencias de importe, moneda o método nunca conceden acceso`, async () => {
    for (const changes of [{ amount: 1 }, { currency: 'USD' }, { method: 'card' }]) {
      await offlineFlow(
        method,
        async ({ request, simulator, payment, cookie, getPayment, access }) => {
          simulator.set(payment.provider_id, { status: 'completed', ...changes });
          const response = await request(`/payments/${payment.order_id}/refresh`, {
            method: 'POST',
            cookie,
            body: {},
          });
          assert.equal(response.status, changes.method ? 503 : 200);
          const saved = (await getPayment()).data.payment;
          assert.equal(saved.status, changes.method ? 'pending' : 'review');
          if (!changes.method) assert.equal(saved.reason, 'amount_mismatch');
          assert.equal((await access()).status, 403);
        },
      );
    }
  });

  test(`${label} HTTP local: respuesta perdida y reinicio conservan la referencia sin otro POST; un 503 no confirma`, async () => {
    await offlineFlow(
      method,
      [
        async ({ payment, creations, simulator }) => {
          assert.ok(payment.payment_reference);
          assert.equal(creations(), 1);
          assert.equal(simulator.events.filter((event) => event.operation === 'find').length, 1);
        },
        async ({
          request,
          simulator,
          reservation,
          payment,
          cookie,
          notify,
          getPayment,
          access,
          creations,
        }) => {
          const repeated = await request('/payments', {
            method: 'POST',
            cookie,
            body: { reservationId: reservation, method },
          });
          assert.equal(repeated.status, 200);
          assert.equal(repeated.data.payment.order_id, payment.order_id);
          assert.equal(repeated.data.payment.payment_reference, payment.payment_reference);
          simulator.control.failReads = true;
          const unavailable = await request(`/payments/${payment.order_id}/refresh`, {
            method: 'POST',
            cookie,
            body: {},
          });
          assert.equal(unavailable.status, 503);
          assert.equal((await getPayment()).data.payment.status, 'pending');
          assert.equal((await access()).status, 403);
          simulator.control.failReads = false;
          simulator.set(payment.provider_id, { status: 'completed' });
          assert.equal(
            (
              await notify(
                payment.provider_id,
                undefined,
                method === 'bank_account' ? 'spei.received' : 'charge.succeeded',
              )
            ).status,
            200,
          );
          assert.equal((await getPayment()).data.payment.status, 'paid');
          assert.equal(creations(), 1);
        },
      ],
      { loseResponse: true },
    );
  });
}
