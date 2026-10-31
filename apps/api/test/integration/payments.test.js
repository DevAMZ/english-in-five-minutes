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

before(async () => {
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
    `CREATE USER ${mysql.escape(username)}@'localhost' IDENTIFIED BY ${mysql.escape(runtimeConfig.password)}`,
  );
  await admin.query(
    `GRANT EXECUTE ON ${mysql.escapeId(database)}.* TO ${mysql.escape(username)}@'localhost'`,
  );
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
    await admin.query(`DROP USER IF EXISTS ${mysql.escape(username)}@'localhost'`);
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
    { method = 'GET', body, cookie, origin = config.origin, authorization } = {},
  ) => {
    const response = await fetch(`${base}${url}`, {
      method,
      headers: {
        ...(origin ? { Origin: origin } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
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
        body: { type: 'verification', verification_code: 'sandbox-code-123' },
      });
      assert.equal(verification.status, 200);
      assert.deepEqual(verification.data, { received: true });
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
